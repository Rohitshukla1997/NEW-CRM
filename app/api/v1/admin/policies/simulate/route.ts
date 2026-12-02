import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getUserModel } from "@/models/User";
import { getPolicyModel } from "@/models/Policy";
import { evaluatePolicy, guardApiRoute } from "@/lib/auth/policy";
import type { PolicyAction, SessionUser } from "@/types/auth.types";

const SimulateSchema = z.object({
  userId: z.string().min(1),
  resourceType: z.string().min(1),
  action: z.string().min(1),
  createdBySelf: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Policy",
    action: "read",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = SimulateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid simulation parameters" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const User = getUserModel(conn);
  const Policy = getPolicyModel(conn);

  const targetUserDoc = await User.findOne({
    _id: parsed.data.userId,
    tenantId: guard.user.tenantId,
  }).lean();

  if (!targetUserDoc) {
    return NextResponse.json({ error: "Target user not found" }, { status: 404 });
  }

  const simulatedUser: SessionUser = {
    id: String(targetUserDoc._id),
    name: targetUserDoc.name,
    email: targetUserDoc.email,
    roleCode: targetUserDoc.roleCode,
    roleTitle: targetUserDoc.roleTitle,
    department: targetUserDoc.department,
    tier: targetUserDoc.tier,
    hierarchyLevel: targetUserDoc.hierarchyLevel,
    tenantId: String(targetUserDoc.tenantId),
    tenantName: guard.user.tenantName,
    allowedModules: targetUserDoc.allowedModules ?? [],
    tokenVersion: targetUserDoc.tokenVersion,
  };

  const baseDecision = evaluatePolicy(simulatedUser, {
    resourceType: parsed.data.resourceType,
    action: parsed.data.action as PolicyAction,
    createdById: parsed.data.createdBySelf ? simulatedUser.id : undefined,
  });

  const matchingPolicies = await Policy.find({
    tenantId: guard.user.tenantId,
    roleCode: simulatedUser.roleCode,
    resourceType: parsed.data.resourceType,
    isActive: true,
  }).lean();

  const explicitDeny = matchingPolicies.find(
    (p) => p.effect === "DENY" && p.actions.includes(parsed.data.action as PolicyAction)
  );
  const explicitAllow = matchingPolicies.find(
    (p) => p.effect === "ALLOW" && p.actions.includes(parsed.data.action as PolicyAction)
  );

  let finalAllowed = baseDecision.allowed;
  let finalReason = baseDecision.reason;
  const maskedFields = Array.from(
    new Set(matchingPolicies.flatMap((p) => p.maskedFields ?? []))
  );

  if (!baseDecision.allowed) {
    finalAllowed = false;
  } else if (explicitDeny) {
    finalAllowed = false;
    finalReason = `Explicit DENY policy "${explicitDeny.name}" overrides allow`;
  } else if (explicitAllow) {
    finalAllowed = true;
    finalReason = `Matched ALLOW policy "${explicitAllow.name}" (scope: ${explicitAllow.scope})`;
  }

  const trace = [
    `1. Actor: ${simulatedUser.name} (${simulatedUser.roleCode} / ${simulatedUser.department} / L${simulatedUser.hierarchyLevel})`,
    `2. Maker-Checker & Core Guard: ${baseDecision.allowed ? "PASS" : `BLOCK (${baseDecision.reason})`}`,
    `3. Custom Policies Evaluated: ${matchingPolicies.length} matching rule(s)`,
    `4. Final Decision: ${finalAllowed ? "ALLOW" : "DENY"} — ${finalReason}`,
  ];

  return NextResponse.json({
    data: {
      decision: finalAllowed ? "ALLOW" : "DENY",
      reason: finalReason,
      maskedFields,
      trace,
    },
  });
}
