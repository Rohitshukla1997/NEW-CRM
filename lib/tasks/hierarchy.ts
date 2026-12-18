import type { Connection } from "mongoose";
import { getUserModel } from "@/models/User";
import { collectSubordinateIds } from "@/lib/hrms/scope";
import type { SessionUser } from "@/types/auth.types";

export const HIERARCHY_LEVEL_LABELS: Record<number, string> = {
  0: "L0 · SuperAdmin",
  1: "L1 · Director",
  2: "L2 · CEO",
  3: "L3 · C-Suite",
  4: "L4 · Department Head",
  5: "L5 · Manager",
  6: "L6 · Team Lead",
  7: "L7 · Staff",
};

export interface EligibleTaskAssignee {
  id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  department: string;
  orgUnitId: string;
  orgUnitName: string;
  managerId: string;
}

export interface TaskHierarchyContext {
  actor: SessionUser;
  canCreateSection: boolean;
  canAssignTasks: boolean;
  eligibleAssignees: EligibleTaskAssignee[];
  eligibleAssigneeIds: Set<string>;
  subordinateIds: Set<string>;
  visibleUserIds: Set<string>;
}

interface RawUserNode {
  _id: unknown;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  department: string;
  orgUnitId?: unknown;
  orgUnitName?: string;
  managerId?: unknown;
  isActive: boolean;
}

/**
 * Resolves which lower-level users (L2–L7) the logged-in actor can assign tasks to
 * and whose tasks they can view.
 */
export async function getTaskHierarchyContext(
  conn: Connection,
  actor: SessionUser
): Promise<TaskHierarchyContext> {
  const User = getUserModel(conn);
  const users = (await User.find({
    tenantId: actor.tenantId,
    isActive: true,
  })
    .select(
      "_id name email roleCode roleTitle tier hierarchyLevel department orgUnitId orgUnitName managerId isActive"
    )
    .sort({ hierarchyLevel: 1, name: 1 })
    .lean()) as unknown as RawUserNode[];

  const actorId = String(actor.id);
  const actorLevel = actor.hierarchyLevel ?? 7;
  const subordinateIds = collectSubordinateIds(actorId, users);

  const canCreateSection = actorLevel <= 6;
  const canAssignTasks = actorLevel <= 6;

  const eligibleAssignees: EligibleTaskAssignee[] = [];
  const eligibleAssigneeIds = new Set<string>();
  const visibleUserIds = new Set<string>([actorId]);

  for (const id of subordinateIds) {
    visibleUserIds.add(id);
  }

  if (canAssignTasks) {
    for (const u of users) {
      const uid = String(u._id);
      if (uid === actorId) continue;

      const targetLevel = u.hierarchyLevel ?? 7;
      // Upper role can only assign to strictly lower role (targetLevel > actorLevel)
      // within L2..L7
      if (targetLevel <= actorLevel || targetLevel < 2 || targetLevel > 7) {
        continue;
      }

      let inScope = false;
      if (actorLevel <= 2) {
        // L0 SuperAdmin, L1 Director, L2 CEO can assign to any lower role (L3-L7)
        inScope = true;
      } else if (subordinateIds.has(uid)) {
        // Direct or indirect reporting subordinate
        inScope = true;
      } else if (
        actor.orgUnitId &&
        u.orgUnitId &&
        String(u.orgUnitId) === String(actor.orgUnitId)
      ) {
        inScope = true;
      } else if (
        actor.orgUnitName &&
        u.orgUnitName &&
        u.orgUnitName.toLowerCase() === actor.orgUnitName.toLowerCase()
      ) {
        inScope = true;
      } else if (
        actor.department &&
        u.department &&
        u.department === actor.department &&
        actor.department !== "GOVERNANCE" &&
        actor.department !== "EXECUTIVE"
      ) {
        inScope = true;
      }

      if (inScope) {
        eligibleAssigneeIds.add(uid);
        visibleUserIds.add(uid);
        eligibleAssignees.push({
          id: uid,
          name: u.name,
          email: u.email,
          roleCode: u.roleCode,
          roleTitle: u.roleTitle,
          tier: u.tier,
          hierarchyLevel: targetLevel,
          department: u.department,
          orgUnitId: u.orgUnitId ? String(u.orgUnitId) : "",
          orgUnitName: u.orgUnitName ?? "",
          managerId: u.managerId ? String(u.managerId) : "",
        });
      }
    }
  }

  return {
    actor,
    canCreateSection,
    canAssignTasks,
    eligibleAssignees,
    eligibleAssigneeIds,
    subordinateIds,
    visibleUserIds,
  };
}
