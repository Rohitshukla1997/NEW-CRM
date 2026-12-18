import { NextResponse } from "next/server";
import { Types, type Connection } from "mongoose";
import { getUserModel } from "@/models/User";
import { collectSubordinateIds } from "@/lib/hrms/scope";
import type { SessionUser } from "@/types/auth.types";

export interface InventoryActorScope {
  actor: SessionUser;
  level: number;
  isTenantWide: boolean; // L0-L2
  visibleUserIds: Set<string>;
}

export function requireMaxLevel(actor: SessionUser, maxLevel: number): NextResponse | null {
  const level = actor.hierarchyLevel ?? 7;
  if (level > maxLevel) {
    return NextResponse.json(
      { error: `Forbidden: Requires hierarchy level <= L${maxLevel}.` },
      { status: 403 }
    );
  }
  return null;
}

export function enforceMakerChecker(
  createdById: unknown,
  actorId: string
): NextResponse | null {
  if (createdById && String(createdById) === String(actorId)) {
    return NextResponse.json(
      {
        error:
          "Maker-Checker violation: You cannot approve, void, refund, or pay a record you created.",
      },
      { status: 403 }
    );
  }
  return null;
}

export async function resolveInventoryScope(
  conn: Connection,
  actor: SessionUser
): Promise<InventoryActorScope> {
  const level = actor.hierarchyLevel ?? 7;
  if (level <= 2) {
    return {
      actor,
      level,
      isTenantWide: true,
      visibleUserIds: new Set([actor.id]),
    };
  }

  const User = getUserModel(conn);
  const users = (await User.find({ tenantId: actor.tenantId, isActive: true })
    .select("_id name email tier hierarchyLevel department orgUnitId orgUnitName managerId")
    .lean()) as Array<{
    _id: unknown;
    name: string;
    email: string;
    tier: string;
    hierarchyLevel: number;
    department: string;
    orgUnitId?: unknown;
    orgUnitName?: string;
    managerId?: unknown;
  }>;

  const subs = collectSubordinateIds(actor.id, users);
  return {
    actor,
    level,
    isTenantWide: false,
    visibleUserIds: new Set([actor.id, ...subs]),
  };
}

export function buildInventoryScopeFilter(scope: InventoryActorScope): Record<string, unknown> {
  const filter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(scope.actor.tenantId),
  };

  if (scope.isTenantWide) return filter;

  if ((scope.level === 3 || scope.level === 4) && scope.actor.orgUnitId && Types.ObjectId.isValid(scope.actor.orgUnitId)) {
    filter.orgUnitId = new Types.ObjectId(scope.actor.orgUnitId);
    return filter;
  }

  // L5-L7: OrgUnit if set, or reporting tree
  if (scope.actor.orgUnitId && Types.ObjectId.isValid(scope.actor.orgUnitId)) {
    filter.orgUnitId = new Types.ObjectId(scope.actor.orgUnitId);
  }
  return filter;
}
