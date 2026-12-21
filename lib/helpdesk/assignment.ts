import type { SessionUser } from "@/types/auth.types";

export const LEVEL_LABELS: Record<number, string> = {
  0: "L0 · SuperAdmin",
  1: "L1 · Director",
  2: "L2 · CEO",
  3: "L3 · C-Suite",
  4: "L4 · Dept Head",
  5: "L5 · Manager",
  6: "L6 · Team Lead",
  7: "L7 · Staff",
  8: "L8 · External",
};

export function canUserAssignTickets(user: SessionUser): boolean {
  return (user.hierarchyLevel ?? 7) <= 6;
}

export function getAssignableUsersFilter(user: SessionUser): Record<string, unknown> | null {
  const level = user.hierarchyLevel ?? 7;
  if (level >= 7) return null;

  const base: Record<string, unknown> = {
    tenantId: user.tenantId,
    isActive: { $ne: false },
    hierarchyLevel: { $gt: level, $lte: 7 },
  };

  // L3 (CSUITE), L4 (DEPARTMENT_HEAD), L5 (MANAGER), L6 (TEAM_LEAD) are scoped to their own department
  if (level >= 3) {
    base.department = user.department;
  }

  return base;
}

export function canAssignTicketTo(
  actor: SessionUser,
  target: { hierarchyLevel: number; department: string }
): { allowed: boolean; reason?: string } {
  const actorLevel = actor.hierarchyLevel ?? 7;
  if (actorLevel >= 7) {
    return { allowed: false, reason: "L7/L8 roles cannot assign tickets to other users." };
  }
  if (target.hierarchyLevel <= actorLevel) {
    return {
      allowed: false,
      reason: `Hierarchy violation: L${actorLevel} cannot assign tickets to L${target.hierarchyLevel}.`,
    };
  }
  if (target.hierarchyLevel > 7) {
    return { allowed: false, reason: "Cannot assign internal tickets to L8 External users." };
  }
  if (actorLevel >= 3 && target.department !== actor.department) {
    return {
      allowed: false,
      reason: `Department scope violation: L${actorLevel} (${actor.department}) cannot assign to ${target.department}.`,
    };
  }
  return { allowed: true };
}

export function getTicketVisibilityFilter(user: SessionUser): Record<string, unknown> {
  const level = user.hierarchyLevel ?? 7;
  if (level <= 2) {
    return { tenantId: user.tenantId };
  }
  if (level <= 6) {
    return {
      tenantId: user.tenantId,
      $or: [
        { department: user.department },
        { assignedToId: user.id },
        { createdById: user.id },
      ],
    };
  }
  return {
    tenantId: user.tenantId,
    $or: [{ assignedToId: user.id }, { createdById: user.id }],
  };
}
