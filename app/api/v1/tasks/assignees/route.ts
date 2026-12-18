import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { guardApiRoute } from "@/lib/auth/policy";
import { getTaskHierarchyContext } from "@/lib/tasks/hierarchy";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const OrgUnit = getOrgUnitModel(conn);

  const [ctx, orgUnits] = await Promise.all([
    getTaskHierarchyContext(conn, guard.user),
    OrgUnit.find({ tenantId: guard.user.tenantId, isActive: true })
      .select("_id organizationName name")
      .sort({ organizationName: 1, name: 1 })
      .lean(),
  ]);

  return NextResponse.json({
    data: {
      actor: {
        id: guard.user.id,
        name: guard.user.name,
        email: guard.user.email,
        roleCode: guard.user.roleCode,
        roleTitle: guard.user.roleTitle,
        tier: guard.user.tier,
        hierarchyLevel: guard.user.hierarchyLevel,
        department: guard.user.department,
        orgUnitName: guard.user.orgUnitName ?? "",
      },
      canCreateSection: ctx.canCreateSection,
      canAssignTasks: ctx.canAssignTasks,
      eligibleAssignees: ctx.eligibleAssignees,
      orgUnits: orgUnits.map((u) => ({
        id: String(u._id),
        organizationName: u.organizationName,
        name: u.name,
      })),
    },
  });
}
