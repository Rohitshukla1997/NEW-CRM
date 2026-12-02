import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getPolicyModel } from "@/models/Policy";
import { getRoleModel } from "@/models/Role";
import { getDelegationModel } from "@/models/Delegation";
import { guardApiRoute } from "@/lib/auth/policy";

const CreatePolicySchema = z.object({
  kind: z.enum(["role", "policy", "delegation"]).default("policy"),
  // Policy fields
  name: z.string().min(2).optional(),
  roleCode: z.string().min(2).optional(),
  resourceType: z.string().min(2).optional(),
  actions: z.array(z.string()).optional(),
  scope: z.string().optional(),
  effect: z.enum(["ALLOW", "DENY"]).optional(),
  maskedFields: z.array(z.string()).optional(),
  // Role fields
  title: z.string().min(2).optional(),
  department: z.string().optional(),
  hierarchyLevel: z.number().int().min(1).max(8).optional(),
  // Delegation fields
  delegateId: z.string().optional(),
  validFrom: z.string().optional(),
  validTo: z.string().optional(),
  reason: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Policy",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Policy = getPolicyModel(conn);
  const Role = getRoleModel(conn);
  const Delegation = getDelegationModel(conn);

  const [policies, roles, delegations] = await Promise.all([
    Policy.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    Role.find({ tenantId: guard.user.tenantId }).sort({ hierarchyLevel: 1 }).lean(),
    Delegation.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
  ]);

  return NextResponse.json({ data: { policies, roles, delegations } });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = CreatePolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
        { status: 400 }
      );
    }

    const guard = await guardApiRoute(req, {
      resourceType: "Policy",
      action: "configure",
    });
    if (!guard.ok) return guard.response;

    if (guard.user.hierarchyLevel > 2) {
      return NextResponse.json(
        { error: "Forbidden", reason: "Only SuperAdmin, Director, or CEO can configure roles & policies" },
        { status: 403 }
      );
    }

    const conn = await getCoreConnection();

    if (parsed.data.kind === "delegation") {
      if (!parsed.data.delegateId || !parsed.data.validFrom || !parsed.data.validTo) {
        return NextResponse.json(
          { error: "delegateId, validFrom, and validTo are required" },
          { status: 400 }
        );
      }
      const Delegation = getDelegationModel(conn);
      const created = await Delegation.create({
        tenantId: guard.user.tenantId,
        delegatorId: guard.user.id,
        delegateId: parsed.data.delegateId,
        roleCode: (parsed.data.roleCode ?? "ACTING_LEAD").toUpperCase().trim(),
        validFrom: new Date(parsed.data.validFrom),
        validTo: new Date(parsed.data.validTo),
        reason: parsed.data.reason ?? "Temporary acting delegation",
        isActive: true,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    if (parsed.data.kind === "role") {
      const Role = getRoleModel(conn);
      const code = (parsed.data.roleCode ?? "CUSTOM").toUpperCase().trim();
      const created = await Role.create({
        tenantId: guard.user.tenantId,
        code,
        title: parsed.data.title ?? code,
        department: (parsed.data.department ?? "SALES") as never,
        hierarchyLevel: parsed.data.hierarchyLevel ?? 7,
        isSystemTemplate: false,
        defaultActions: (parsed.data.actions ?? ["read", "list"]) as never,
        defaultScope: (parsed.data.scope ?? "department") as never,
      });
      return NextResponse.json({ data: created }, { status: 201 });
    }

    const Policy = getPolicyModel(conn);
    const code = (parsed.data.roleCode ?? "BDE").toUpperCase().trim();
    const created = await Policy.create({
      tenantId: guard.user.tenantId,
      name: parsed.data.name ?? `${code} ${parsed.data.resourceType}`,
      roleCode: code,
      resourceType: parsed.data.resourceType ?? "Lead",
      actions: (parsed.data.actions ?? ["read", "list"]) as never,
      scope: (parsed.data.scope ?? "department") as never,
      effect: parsed.data.effect ?? "ALLOW",
      maskedFields: parsed.data.maskedFields ?? [],
      isActive: true,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to save policy";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
