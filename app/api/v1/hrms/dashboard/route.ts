import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { ensureUsersSyncedToHrmsEmployees } from "@/lib/hrms/repositories/employee.repo";
import {
  getEmployeeAssignmentModel,
  getHrmsEmployeeModel,
} from "@/models/hrms/Employee";
import { getOrgUnitModel } from "@/models/OrgUnit";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    await ensureUsersSyncedToHrmsEmployees(conn, guard.user.tenantId);

    const scope = await resolveHrmsScope(conn, guard.user, "Employee", "list");
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const EmployeeAssignment = getEmployeeAssignmentModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const { searchParams } = new URL(req.url);
    const organizationName = searchParams.get("organizationName")?.trim() ?? "";
    const orgUnitId = searchParams.get("orgUnitId")?.trim() ?? "";

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      isDeleted: false,
    };
    if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }
    if (organizationName && organizationName !== "ALL") {
      filter.organizationName = organizationName;
    }
    if (orgUnitId && orgUnitId !== "ALL") {
      filter.orgUnitId = orgUnitId;
    }

    const [employees, orgUnits] = await Promise.all([
      HrmsEmployee.find(filter).sort({ createdAt: -1 }).lean(),
      OrgUnit.find({ tenantId: guard.user.tenantId, isActive: true })
        .select("_id name organizationName")
        .lean(),
    ]);

    const orgUnitMap = new Map(
      orgUnits.map((o) => [String(o._id), { name: o.name, organizationName: o.organizationName ?? "" }])
    );

    const monthPrefix = new Date().toISOString().slice(0, 7);
    let activeCount = 0;
    let probationCount = 0;
    let onLeaveCount = 0;
    let noticeCount = 0;
    let exitedCount = 0;
    let newJoinersThisMonth = 0;
    let totalMonthlyBasePayroll = 0;

    const deptCounts = new Map<string, number>();
    const orgCounts = new Map<string, number>();
    const typeCounts = new Map<string, number>();

    const canSeeSalary =
      !scope.maskedFields.has("baseSalary") &&
      !scope.maskedFields.has("*");

    for (const emp of employees) {
      if (emp.status === "ACTIVE") activeCount++;
      else if (emp.status === "PROBATION") probationCount++;
      else if (emp.status === "ON_LEAVE") onLeaveCount++;
      else if (emp.status === "NOTICE") noticeCount++;
      else if (emp.status === "EXITED") exitedCount++;

      if (emp.joiningDate?.startsWith(monthPrefix)) {
        newJoinersThisMonth++;
      }

      if (canSeeSalary && emp.status !== "EXITED") {
        totalMonthlyBasePayroll += Number(emp.baseSalary ?? 0);
      }

      const deptLabel = emp.orgUnitId
        ? orgUnitMap.get(String(emp.orgUnitId))?.name ?? "Unassigned"
        : "Unassigned";
      deptCounts.set(deptLabel, (deptCounts.get(deptLabel) ?? 0) + 1);

      const orgLabel = emp.organizationName || "Unassigned Org";
      orgCounts.set(orgLabel, (orgCounts.get(orgLabel) ?? 0) + 1);

      const empType = emp.employmentType || "FULL_TIME";
      typeCounts.set(empType, (typeCounts.get(empType) ?? 0) + 1);
    }

    const profileIds = employees.map((e) => e._id);
    const recentAssignments = profileIds.length
      ? await EmployeeAssignment.find({
          tenantId: guard.user.tenantId,
          employeeProfileId: { $in: profileIds },
        })
          .sort({ createdAt: -1 })
          .limit(8)
          .lean()
      : [];

    const employeeNameByProfileId = new Map(
      employees.map((e) => [String(e._id), { fullName: e.fullName, employeeId: e.employeeId }])
    );

    return NextResponse.json({
      kpis: {
        totalEmployees: employees.length,
        activeCount,
        probationCount,
        onLeaveCount,
        noticeCount,
        exitedCount,
        newJoinersThisMonth,
        totalMonthlyBasePayroll: canSeeSalary ? totalMonthlyBasePayroll : null,
      },
      distributions: {
        status: [
          { label: "Active", value: activeCount },
          { label: "Probation", value: probationCount },
          { label: "On Leave", value: onLeaveCount },
          { label: "Notice", value: noticeCount },
          { label: "Exited", value: exitedCount },
        ],
        departments: Array.from(deptCounts.entries())
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => b.value - a.value)
          .slice(0, 8),
        organizations: Array.from(orgCounts.entries())
          .map(([label, value]) => ({ label, value }))
          .sort((a, b) => b.value - a.value),
        employmentTypes: Array.from(typeCounts.entries()).map(([label, value]) => ({
          label,
          value,
        })),
      },
      recentJoiners: employees.slice(0, 6).map((e) => ({
        _id: String(e._id),
        employeeId: e.employeeId,
        fullName: e.fullName,
        designation: e.designation,
        organizationName: e.organizationName || "",
        departmentName: e.orgUnitId ? orgUnitMap.get(String(e.orgUnitId))?.name ?? "" : "",
        joiningDate: e.joiningDate,
        status: e.status,
      })),
      recentAssignments: recentAssignments.map((a) => ({
        _id: String(a._id),
        employeeName:
          employeeNameByProfileId.get(String(a.employeeProfileId))?.fullName ?? "Employee",
        employeeId:
          employeeNameByProfileId.get(String(a.employeeProfileId))?.employeeId ?? "",
        changeType: a.changeType,
        designation: a.designation,
        organizationName: a.organizationName || "",
        effectiveFrom: a.effectiveFrom,
        reason: a.reason || "",
      })),
      scope: {
        isUnrestricted: scope.isUnrestricted,
        actorLevel: guard.user.hierarchyLevel,
        actorTier: guard.user.tier,
      },
    });
  } catch (err) {
    console.error("HRMS Dashboard GET error:", err);
    return NextResponse.json(
      { error: "Failed to load HRMS dashboard metrics" },
      { status: 500 }
    );
  }
}
