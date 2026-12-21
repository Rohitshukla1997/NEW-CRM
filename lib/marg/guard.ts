import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import type { PolicyAction } from "@/types/auth.types";
import { evaluateMargPermission, type MargPermissionKey } from "@/lib/marg/permissions";

export async function guardMargRoute(
  req: NextRequest,
  opts: {
    resourceType: string;
    action: PolicyAction;
    permission: MargPermissionKey;
    companyId?: string;
    createdById?: string;
    requiresMakerChecker?: boolean;
  }
) {
  const base = await guardApiRoute(req, {
    resourceType: opts.resourceType,
    action: opts.action,
    createdById: opts.createdById,
  });
  if (!base.ok) return base;

  const decision = evaluateMargPermission(base.user, {
    permission: opts.permission,
    targetCompanyId: opts.companyId,
    createdById: opts.createdById,
    requiresMakerChecker: opts.requiresMakerChecker,
  });

  if (!decision.allowed) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "Forbidden", reason: decision.reason, correlationId: base.correlationId },
        { status: 403 }
      ),
    };
  }

  return base;
}
