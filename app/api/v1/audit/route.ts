import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getAuditEventModel } from "@/models/AuditEvent";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";

interface ScopeUserNode {
  _id: unknown;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  roleTitle: string;
  orgUnitName?: string;
  managerId?: unknown;
}

function collectDescendantIds(rootId: string, nodes: ScopeUserNode[]): Set<string> {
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

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AuditEvent",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 20)));
  const search = (searchParams.get("search") ?? "").trim();
  const decision = (searchParams.get("decision") ?? "").trim();
  const levelParam = (searchParams.get("level") ?? "").trim();
  const actorIdParam = (searchParams.get("actorId") ?? "").trim();
  const branchRootId = (searchParams.get("branchRootId") ?? "").trim();

  const conn = await getCoreConnection();
  const AuditEvent = getAuditEventModel(conn);
  const User = getUserModel(conn);

  const allTenantUsers = (await User.find({ tenantId: guard.user.tenantId })
    .select("_id name email tier hierarchyLevel roleTitle orgUnitName managerId")
    .sort({ hierarchyLevel: 1, name: 1 })
    .lean()) as ScopeUserNode[];

  const userById = new Map(allTenantUsers.map((u) => [String(u._id), u]));

  // Determine which user IDs this actor is permitted to view logs for
  let visibleUsers: ScopeUserNode[];
  if (guard.user.hierarchyLevel === 0) {
    // SuperAdmin sees all roles (L0-L7)
    visibleUsers = allTenantUsers;
  } else {
    const descendantIds = collectDescendantIds(guard.user.id, allTenantUsers);
    // Include self + strictly lower-level users in reporting subtree
    // (For L3/L4 also include lower-level users in their same Org/Department if unlinked)
    visibleUsers = allTenantUsers.filter((u) => {
      const id = String(u._id);
      if (id === guard.user.id) return true;
      if (u.hierarchyLevel <= guard.user.hierarchyLevel) return false;
      if (descendantIds.has(id)) return true;
      if (guard.user.hierarchyLevel === 3 && guard.user.orgUnitName) {
        return (
          u.orgUnitName === guard.user.orgUnitName ||
          u.orgUnitName?.endsWith(`— ${guard.user.orgUnitName}`)
        );
      }
      return false;
    });
  }

  let scopedActorIds = visibleUsers.map((u) => String(u._id));
  const visibleSet = new Set(scopedActorIds);

  // Cascading hierarchy branch filter: include selected node + all its descendants
  if (branchRootId && branchRootId !== "ALL") {
    if (visibleSet.has(branchRootId)) {
      const branchDescendants = collectDescendantIds(branchRootId, allTenantUsers);
      const branchSet = new Set([branchRootId, ...Array.from(branchDescendants)]);
      scopedActorIds = scopedActorIds.filter((id) => branchSet.has(id));
    } else {
      scopedActorIds = [];
    }
  }

  // Optional level filter (e.g. only L4, L5, etc.)
  if (levelParam && levelParam !== "ALL") {
    const targetLvl = Number(levelParam);
    if (!Number.isNaN(targetLvl)) {
      const lvlSet = new Set(
        visibleUsers
          .filter((u) => u.hierarchyLevel === targetLvl)
          .map((u) => String(u._id))
      );
      scopedActorIds = scopedActorIds.filter((id) => lvlSet.has(id));
    }
  }

  // Optional specific actor filter (must still be within allowed scope)
  if (actorIdParam && actorIdParam !== "ALL") {
    const allowedSet = new Set(scopedActorIds);
    scopedActorIds = allowedSet.has(actorIdParam) ? [actorIdParam] : [];
  }

  const filter: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (
    guard.user.hierarchyLevel > 0 ||
    (branchRootId && branchRootId !== "ALL") ||
    (levelParam && levelParam !== "ALL") ||
    (actorIdParam && actorIdParam !== "ALL")
  ) {
    filter.actorId = { $in: scopedActorIds };
  }

  if (decision === "ALLOW" || decision === "DENY") {
    filter.decision = decision;
  }
  if (search) {
    filter.$or = [
      { actorEmail: { $regex: search, $options: "i" } },
      { action: { $regex: search, $options: "i" } },
      { resourceType: { $regex: search, $options: "i" } },
      { reason: { $regex: search, $options: "i" } },
      { correlationId: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total] = await Promise.all([
    AuditEvent.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditEvent.countDocuments(filter),
  ]);

  const enrichedRows = rows.map((r) => {
    const actor = r.actorId ? userById.get(String(r.actorId)) : undefined;
    return {
      ...r,
      actorName: actor?.name ?? "",
      actorTier: actor?.tier ?? "",
      actorLevel: actor?.hierarchyLevel ?? null,
      actorRoleTitle: actor?.roleTitle ?? "",
    };
  });

  return NextResponse.json({
    data: enrichedRows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
    options: {
      actors: visibleUsers.map((u) => ({
        _id: String(u._id),
        name: u.name,
        email: u.email,
        tier: u.tier,
        hierarchyLevel: u.hierarchyLevel,
        roleTitle: u.roleTitle,
        orgUnitName: u.orgUnitName ?? "",
        managerId: u.managerId ? String(u.managerId) : "",
      })),
    },
  });
}
