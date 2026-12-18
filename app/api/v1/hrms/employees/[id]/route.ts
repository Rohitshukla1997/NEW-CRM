import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { UpdateEmployeeSchema } from "@/lib/hrms/dto/employee.dto";
import {
  getEmployeeProfileWithRelations,
  maskEmployeeRecord,
} from "@/lib/hrms/repositories/employee.repo";
import { assertCanManageTarget, resolveHrmsScope } from "@/lib/hrms/scope";
import { updateEmployeeProfile } from "@/lib/hrms/services/employee.service";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { getUserModel } from "@/models/User";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "read",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const { profile, assignments, documents } = await getEmployeeProfileWithRelations(
      conn,
      guard.user.tenantId,
      id
    );

    if (!profile) {
      return NextResponse.json({ error: "Employee not found" }, { status: 404 });
    }

    const scope = await resolveHrmsScope(conn, guard.user, "Employee", "read");
    const targetCheck = assertCanManageTarget(scope, String(profile.userId), true);
    if (!targetCheck.ok) {
      return NextResponse.json(
        { error: targetCheck.reason },
        { status: targetCheck.status }
      );
    }

    const User = getUserModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const [userDoc, orgUnitDoc, managerDoc] = await Promise.all([
      User.findById(profile.userId)
        .select("_id name email tier hierarchyLevel roleTitle")
        .lean(),
      profile.orgUnitId
        ? OrgUnit.findById(profile.orgUnitId).select("_id name organizationName").lean()
        : null,
      profile.reportingTo
        ? User.findById(profile.reportingTo)
            .select("_id name email tier hierarchyLevel roleTitle")
            .lean()
        : null,
    ]);

    const isSelf = String(profile.userId) === guard.user.id;
    const maskedProfile = maskEmployeeRecord(
      profile as unknown as Record<string, unknown>,
      scope.maskedFields,
      isSelf
    );

    return NextResponse.json({
      profile: {
        ...maskedProfile,
        departmentName: orgUnitDoc?.name ?? "",
        organizationName:
          (profile.organizationName || orgUnitDoc?.organizationName) ?? "",
        tier: userDoc?.tier ?? "STAFF",
        hierarchyLevel: userDoc?.hierarchyLevel ?? 7,
        reportingManager: managerDoc
          ? {
              _id: String(managerDoc._id),
              name: managerDoc.name,
              email: managerDoc.email,
              tier: managerDoc.tier,
              hierarchyLevel: managerDoc.hierarchyLevel,
            }
          : null,
      },
      assignments,
      documents,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to fetch employee profile";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    console.error("HRMS Employee [id] GET error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "update",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = UpdateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const updated = await updateEmployeeProfile(
      conn,
      guard.user,
      guard.correlationId,
      id,
      parsed.data
    );

    return NextResponse.json({
      employee: updated,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update employee";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("policy")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    console.error("HRMS Employee [id] PATCH error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
