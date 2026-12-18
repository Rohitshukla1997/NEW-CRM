import type { Connection } from "mongoose";
import { getUserModel } from "@/models/User";
import { getPolicyModel } from "@/models/Policy";
import type { PolicyAction, SessionUser } from "@/types/auth.types";

export interface HrmsActorScope {
  actor: SessionUser;
  isUnrestricted: boolean; // L0 SuperAdmin, L1 Director, L2 CEO (within branch)
  visibleUserIds: Set<string>;
  subordinateUserIds: Set<string>;
  canViewCompensation: boolean;
  maskedFields: Set<string>;
}

interface ScopeUserNode {
  _id: unknown;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  department: string;
  orgUnitId?: unknown;
  orgUnitName?: string;
  managerId?: unknown;
}

export function collectSubordinateIds(
  rootId: string,
  nodes: ScopeUserNode[]
): Set<string> {
  const byManager = new Map<string, string[]>();
  for (const n of nodes) {
    const mId = n.managerId ? String(n.managerId) : "";
    if (!mId) continue;
    const list = byManager.get(mId) ?? [];
    list.push(String(n._id));
    byManager.set(mId, list);
  }
  const visited = new Set<string>();
  const queue = [...(byManager.get(rootId) ?? [])];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const child of byManager.get(curr) ?? []) {
      queue.push(child);
    }
  }
  return visited;
}

/**
 * Evaluates explicit Policy overrides (DENY always overrides ALLOW)
 * for a given resourceType and action.
 */
export async function checkExplicitHrmsPolicy(
  conn: Connection,
  actor: SessionUser,
  resourceType: string,
  action: PolicyAction
): Promise<{
  denied: boolean;
  allowedCrossDept: boolean;
  maskedFields: string[];
  reason?: string;
}> {
  const Policy = getPolicyModel(conn);
  const policies = await Policy.find({
    tenantId: actor.tenantId,
    roleCode: actor.roleCode,
    resourceType: { $in: [resourceType, "*"] },
    actions: action,
    isActive: true,
  }).lean();

  const denyPolicy = policies.find((p) => p.effect === "DENY");
  if (denyPolicy) {
    return {
      denied: true,
      allowedCrossDept: false,
      maskedFields: denyPolicy.maskedFields ?? [],
      reason: `Denied by policy: ${denyPolicy.name}`,
    };
  }

  const allowCrossDept = policies.some(
    (p) =>
      p.effect === "ALLOW" &&
      (p.scope === "company" || p.scope === "group" || p.scope === "explicit_records")
  );
  const maskedFields = policies.flatMap((p) => p.maskedFields ?? []);

  return {
    denied: false,
    allowedCrossDept: allowCrossDept,
    maskedFields,
  };
}

/**
 * Resolves the actor's hierarchical HRMS scope (L0-L7) using User.managerId
 * reporting edges, OrgUnit boundaries, and Policy overrides.
 */
export async function resolveHrmsScope(
  conn: Connection,
  actor: SessionUser,
  resourceType = "Employee",
  action: PolicyAction = "list"
): Promise<HrmsActorScope> {
  const User = getUserModel(conn);
  const [allUsers, policyEval] = await Promise.all([
    User.find({ tenantId: actor.tenantId })
      .select("_id name email tier hierarchyLevel department orgUnitId orgUnitName managerId")
      .lean() as Promise<ScopeUserNode[]>,
    checkExplicitHrmsPolicy(conn, actor, resourceType, action),
  ]);

  const subordinateUserIds = new Set<string>();
  const visibleUserIds = new Set<string>([actor.id]);

  if (actor.hierarchyLevel === 0) {
    for (const u of allUsers) {
      const id = String(u._id);
      visibleUserIds.add(id);
      if (id !== actor.id) subordinateUserIds.add(id);
    }
  } else {
    const treeDescendants = collectSubordinateIds(actor.id, allUsers);
    for (const u of allUsers) {
      const id = String(u._id);
      if (id === actor.id) continue;
      if (u.hierarchyLevel <= actor.hierarchyLevel) continue;

      const inTree = treeDescendants.has(id);
      const inSameOrg =
        actor.hierarchyLevel === 3 &&
        Boolean(actor.orgUnitName) &&
        (u.orgUnitName === actor.orgUnitName ||
          Boolean(u.orgUnitName?.endsWith(`— ${actor.orgUnitName}`)));
      const inSameDept =
        actor.hierarchyLevel === 4 &&
        ((Boolean(actor.orgUnitId) &&
          String(u.orgUnitId ?? "") === actor.orgUnitId) ||
          u.department === actor.department);

      if (inTree || inSameOrg || inSameDept || policyEval.allowedCrossDept) {
        subordinateUserIds.add(id);
        visibleUserIds.add(id);
      }
    }
  }

  const canViewCompensation =
    actor.hierarchyLevel === 0 ||
    actor.department === "HR_ADMIN" ||
    actor.department === "FINANCE" ||
    policyEval.allowedCrossDept;

  const maskedFields = new Set(policyEval.maskedFields);
  if (!canViewCompensation) {
    maskedFields.add("baseSalary");
    maskedFields.add("bankDetails");
  }

  return {
    actor,
    isUnrestricted: actor.hierarchyLevel === 0 || policyEval.allowedCrossDept,
    visibleUserIds,
    subordinateUserIds,
    canViewCompensation,
    maskedFields,
  };
}

/**
 * Prevents users from editing/approving their own protected HR records
 * via managerial permissions, and blocks out-of-scope access.
 */
export function assertCanManageTarget(
  scope: HrmsActorScope,
  targetUserId: string,
  allowSelf = false
): { ok: true } | { ok: false; status: number; reason: string } {
  if (!allowSelf && targetUserId === scope.actor.id) {
    return {
      ok: false,
      status: 403,
      reason: "Forbidden: users cannot modify or approve their own protected HR records",
    };
  }
  if (scope.actor.hierarchyLevel >= 7 && targetUserId !== scope.actor.id) {
    return {
      ok: false,
      status: 403,
      reason: "Forbidden: L7 Staff cannot access other employees' records",
    };
  }
  if (!scope.visibleUserIds.has(targetUserId)) {
    return {
      ok: false,
      status: 403,
      reason: "Forbidden: target employee is outside your hierarchical/organisation scope",
    };
  }
  if (!allowSelf && scope.actor.hierarchyLevel > 0 && !scope.subordinateUserIds.has(targetUserId)) {
    return {
      ok: false,
      status: 403,
      reason: "Forbidden: cannot manage peer or higher-level employee records",
    };
  }
  return { ok: true };
}

/**
 * Maker-Checker enforcement: creator cannot approve/release their own request or run.
 */
export function assertMakerChecker(
  actorId: string,
  createdById: unknown
): { ok: true } | { ok: false; reason: string } {
  if (createdById && String(createdById) === actorId) {
    return {
      ok: false,
      reason: "Maker-Checker violation: creator cannot approve or release their own record",
    };
  }
  return { ok: true };
}
