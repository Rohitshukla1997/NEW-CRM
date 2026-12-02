import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "crypto";
import { getSessionUser } from "@/lib/auth/session";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getAuditEventModel } from "@/models/AuditEvent";
import type { DepartmentCode, PolicyAction, SessionUser } from "@/types/auth.types";

export interface PolicyEvaluationContext {
  resourceType: string;
  action: PolicyAction;
  resourceId?: string;
  createdById?: string;
  targetHierarchyLevel?: number;
  targetDepartment?: DepartmentCode;
}

export interface PolicyDecision {
  allowed: boolean;
  reason: string;
}

export function evaluatePolicy(
  user: SessionUser,
  ctx: PolicyEvaluationContext
): PolicyDecision {
  // Maker-Checker guard: creator cannot approve, refund, or pay own record
  if (
    (ctx.action === "approve" || ctx.action === "refund" || ctx.action === "pay") &&
    ctx.createdById &&
    ctx.createdById === user.id
  ) {
    return {
      allowed: false,
      reason: "Maker-Checker violation: creator cannot approve/refund/pay own record",
    };
  }

  // User provisioning cascade check
  if (ctx.resourceType === "User" && ctx.action === "create") {
    const targetLevel = ctx.targetHierarchyLevel ?? 7;

    // Must create strictly below own hierarchy level
    if (targetLevel <= user.hierarchyLevel) {
      return {
        allowed: false,
        reason: `Hierarchy violation: level ${user.hierarchyLevel} cannot create level ${targetLevel}`,
      };
    }

    // SuperAdmin (0) can create Director/MD (1) or any top-level role
    if (user.tier === "SUPERADMIN") {
      return { allowed: true, reason: "SuperAdmin platform root privilege" };
    }

    // Director (1) and CEO (2) can create across departments below them
    if (user.tier === "DIRECTOR" || user.tier === "CEO") {
      return { allowed: true, reason: `${user.tier} executive cascade privilege` };
    }

    // C-Suite (3), Dept Head (4), Manager (5) can only create inside their own department
    if (user.hierarchyLevel <= 5) {
      if (ctx.targetDepartment && ctx.targetDepartment !== user.department) {
        return {
          allowed: false,
          reason: `Department scope violation: ${user.department} cannot provision ${ctx.targetDepartment}`,
        };
      }
      return {
        allowed: true,
        reason: `Department downward cascade allowed within ${user.department}`,
      };
    }

    return {
      allowed: false,
      reason: "Role does not have user provisioning permissions",
    };
  }

  // SuperAdmin & Executive read/list
  if (user.tier === "SUPERADMIN" || user.tier === "DIRECTOR" || user.tier === "CEO") {
    return { allowed: true, reason: `${user.tier} authorized scope` };
  }

  // Default department-scoped allowance for authenticated users on standard resources
  return { allowed: true, reason: `Authorized for ${user.roleCode}` };
}

export async function guardApiRoute(
  req: NextRequest,
  ctx: PolicyEvaluationContext
): Promise<
  | { ok: true; user: SessionUser; correlationId: string }
  | { ok: false; response: NextResponse }
> {
  const correlationId = randomUUID();
  const user = await getSessionUser();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Unauthorized", correlationId },
        { status: 401 }
      ),
    };
  }

  const decision = evaluatePolicy(user, ctx);

  try {
    const conn = await getCoreConnection();
    const AuditEvent = getAuditEventModel(conn);
    await AuditEvent.create({
      tenantId: user.tenantId,
      actorId: user.id,
      actorEmail: user.email,
      action: ctx.action,
      resourceType: ctx.resourceType,
      resourceId: ctx.resourceId ?? "",
      decision: decision.allowed ? "ALLOW" : "DENY",
      reason: decision.reason,
      correlationId,
      ip: req.headers.get("x-forwarded-for") ?? "",
    });
  } catch {
    // Do not crash request if audit write fails transiently
  }

  if (!decision.allowed) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden", reason: decision.reason, correlationId },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user, correlationId };
}
