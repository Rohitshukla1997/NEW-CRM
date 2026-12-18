import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { getHrmsAttendanceModel } from "@/models/hrms/Attendance";
import { getOrgUnitModel } from "@/models/OrgUnit";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const scope = await resolveHrmsScope(conn, guard.user, "Attendance", "list");
    const HrmsAttendance = getHrmsAttendanceModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const { searchParams } = new URL(req.url);
    const month =
      searchParams.get("month")?.trim() || new Date().toISOString().slice(0, 7);
    const organizationName = searchParams.get("organizationName")?.trim() || "ALL";
    const orgUnitId = searchParams.get("orgUnitId")?.trim() || "ALL";

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      attendanceDate: { $regex: `^${month}` },
    };

    if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }
    if (organizationName !== "ALL") {
      filter.organizationName = organizationName;
    }
    if (orgUnitId !== "ALL") {
      filter.orgUnitId = orgUnitId;
    }

    const [records, orgUnits] = await Promise.all([
      HrmsAttendance.find(filter).sort({ attendanceDate: 1 }).lean(),
      OrgUnit.find({ tenantId: guard.user.tenantId, isActive: true })
        .select("_id name organizationName")
        .lean(),
    ]);

    const deptNameMap = new Map(
      orgUnits.map((u) => [String(u._id), u.name])
    );

    const totals = {
      totalRecords: records.length,
      present: 0,
      absent: 0,
      halfDay: 0,
      late: 0,
      onLeave: 0,
      wfh: 0,
      missingPunch: 0,
      totalOvertimeMinutes: 0,
      totalWorkingMinutes: 0,
    };

    const byEmployee = new Map<
      string,
      {
        employeeId: string;
        fullName: string;
        department: string;
        organizationName: string;
        present: number;
        absent: number;
        halfDay: number;
        late: number;
        onLeave: number;
        wfh: number;
        missingPunch: number;
        totalWorkingMinutes: number;
        overtimeMinutes: number;
      }
    >();

    const byDepartment = new Map<
      string,
      {
        department: string;
        total: number;
        present: number;
        absent: number;
        late: number;
        overtimeMinutes: number;
      }
    >();

    for (const r of records) {
      const isMissingPunch =
        (r.status === "PRESENT" || r.status === "LATE" || r.status === "WFH") &&
        (!r.actualCheckIn || !r.actualCheckOut);

      if (r.status === "PRESENT") totals.present++;
      else if (r.status === "ABSENT") totals.absent++;
      else if (r.status === "HALF_DAY") totals.halfDay++;
      else if (r.status === "LATE") totals.late++;
      else if (r.status === "ON_LEAVE") totals.onLeave++;
      else if (r.status === "WFH") totals.wfh++;
      if (isMissingPunch) totals.missingPunch++;
      if (r.lateMinutes > 0 && r.status !== "LATE") totals.late++;

      totals.totalOvertimeMinutes += r.overtimeMinutes ?? 0;
      totals.totalWorkingMinutes += r.totalWorkingMinutes ?? 0;

      const deptName = r.orgUnitId
        ? deptNameMap.get(String(r.orgUnitId)) ?? "Unassigned"
        : "Unassigned";

      const empKey = String(r.employeeProfileId);
      const empAgg = byEmployee.get(empKey) ?? {
        employeeId: r.employeeId,
        fullName: r.fullName,
        department: deptName,
        organizationName: r.organizationName ?? "",
        present: 0,
        absent: 0,
        halfDay: 0,
        late: 0,
        onLeave: 0,
        wfh: 0,
        missingPunch: 0,
        totalWorkingMinutes: 0,
        overtimeMinutes: 0,
      };
      if (r.status === "PRESENT") empAgg.present++;
      else if (r.status === "ABSENT") empAgg.absent++;
      else if (r.status === "HALF_DAY") empAgg.halfDay++;
      else if (r.status === "ON_LEAVE") empAgg.onLeave++;
      else if (r.status === "WFH") empAgg.wfh++;
      if (r.status === "LATE" || r.lateMinutes > 0) empAgg.late++;
      if (isMissingPunch) empAgg.missingPunch++;
      empAgg.totalWorkingMinutes += r.totalWorkingMinutes ?? 0;
      empAgg.overtimeMinutes += r.overtimeMinutes ?? 0;
      byEmployee.set(empKey, empAgg);

      const deptAgg = byDepartment.get(deptName) ?? {
        department: deptName,
        total: 0,
        present: 0,
        absent: 0,
        late: 0,
        overtimeMinutes: 0,
      };
      deptAgg.total++;
      if (r.status === "PRESENT" || r.status === "WFH" || r.status === "LATE") {
        deptAgg.present++;
      }
      if (r.status === "ABSENT") deptAgg.absent++;
      if (r.status === "LATE" || r.lateMinutes > 0) deptAgg.late++;
      deptAgg.overtimeMinutes += r.overtimeMinutes ?? 0;
      byDepartment.set(deptName, deptAgg);
    }

    return NextResponse.json({
      month,
      totals,
      employeeRollup: Array.from(byEmployee.values()).sort((a, b) =>
        a.employeeId.localeCompare(b.employeeId)
      ),
      departmentComparison: Array.from(byDepartment.values()).sort(
        (a, b) => b.total - a.total
      ),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
