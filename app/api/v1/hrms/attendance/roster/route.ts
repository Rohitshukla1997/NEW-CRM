import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { AssignRosterPolicySchema } from "@/lib/hrms/dto/attendance.dto";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { ensureUsersSyncedToHrmsEmployees } from "@/lib/hrms/repositories/employee.repo";
import {
  assignRosterPolicyToEmployees,
  getNowIST,
  resolveEffectivePolicyForDate,
} from "@/lib/hrms/services/attendance.service";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import { getAttendancePolicyModel } from "@/models/hrms/Attendance";
import { getOrgUnitModel } from "@/models/OrgUnit";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    await ensureUsersSyncedToHrmsEmployees(conn, guard.user.tenantId);

    const scope = await resolveHrmsScope(conn, guard.user, "Attendance", "list");
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const AttendancePolicy = getAttendancePolicyModel(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const { searchParams } = new URL(req.url);
    const organizationName = searchParams.get("organizationName")?.trim() || "ALL";
    const orgUnitId = searchParams.get("orgUnitId")?.trim() || "ALL";
    const search = searchParams.get("search")?.trim() || "";
    const today = getNowIST().date;

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      isDeleted: false,
      status: { $ne: "EXITED" },
    };
    if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }
    if (organizationName !== "ALL") filter.organizationName = organizationName;
    if (orgUnitId !== "ALL") filter.orgUnitId = orgUnitId;
    if (search) {
      filter.$or = [
        { fullName: { $regex: search, $options: "i" } },
        { employeeId: { $regex: search, $options: "i" } },
        { designation: { $regex: search, $options: "i" } },
      ];
    }

    const [employees, policies, orgUnits] = await Promise.all([
      HrmsEmployee.find(filter).sort({ employeeId: 1 }).limit(200).lean(),
      AttendancePolicy.find({ tenantId: guard.user.tenantId, isActive: true })
        .sort({ name: 1 })
        .lean(),
      OrgUnit.find({ tenantId: guard.user.tenantId }).select("_id name").lean(),
    ]);

    const deptMap = new Map(orgUnits.map((o) => [String(o._id), o.name]));

    const rosterRows = await Promise.all(
      employees.map(async (emp) => {
        const activePolicy = await resolveEffectivePolicyForDate(
          conn,
          guard.user.tenantId,
          emp,
          today
        );
        return {
          _id: String(emp._id),
          userId: String(emp.userId),
          employeeId: emp.employeeId,
          fullName: emp.fullName,
          designation: emp.designation,
          organizationName: emp.organizationName ?? "",
          departmentName: emp.orgUnitId
            ? deptMap.get(String(emp.orgUnitId)) ?? ""
            : "",
          activePolicy: activePolicy
            ? {
                _id: String(activePolicy._id),
                name: activePolicy.name,
                policyType: activePolicy.policyType,
                checkInTime: activePolicy.checkInTime,
                checkOutTime: activePolicy.checkOutTime,
              }
            : null,
          shiftHistory: emp.shiftHistory ?? [],
        };
      })
    );

    return NextResponse.json({
      date: today,
      employees: rosterRows,
      policies,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load roster";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 5) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L5 managers/HR can assign employee rosters" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = AssignRosterPolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid roster payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const result = await assignRosterPolicyToEmployees(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ ...result, correlationId: guard.correlationId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to assign roster";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
