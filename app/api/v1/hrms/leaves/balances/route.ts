import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { getOrInitLeaveBalances } from "@/lib/hrms/services/leave-holiday.service";
import { ensureUsersSyncedToHrmsEmployees } from "@/lib/hrms/repositories/employee.repo";
import { getHrmsEmployeeModel } from "@/models/hrms/Employee";
import { getLeaveBalanceModel } from "@/models/hrms/LeaveHoliday";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    await ensureUsersSyncedToHrmsEmployees(conn, guard.user.tenantId);

    const scope = await resolveHrmsScope(conn, guard.user, "Leave", "list");
    const HrmsEmployee = getHrmsEmployeeModel(conn);
    const LeaveBalance = getLeaveBalanceModel(conn);

    const { searchParams } = new URL(req.url);
    const year = Number(searchParams.get("year") ?? new Date().getFullYear());
    const onlySelf = searchParams.get("self") === "true";

    const selfProfile = await HrmsEmployee.findOne({
      tenantId: guard.user.tenantId,
      userId: guard.user.id,
      isDeleted: false,
    }).lean();

    if (selfProfile) {
      await getOrInitLeaveBalances(conn, guard.user.tenantId, selfProfile, year);
    }

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
      year,
    };
    if (onlySelf) {
      filter.userId = guard.user.id;
    } else if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }

    const balances = await LeaveBalance.find(filter)
      .sort({ employeeId: 1, leaveTypeCode: 1 })
      .limit(200)
      .lean();

    return NextResponse.json({ balances, year });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load balances";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
