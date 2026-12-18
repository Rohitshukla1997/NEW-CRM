import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getPayrollTrackV2Model } from "@/models/hrms/Payroll";
import { getOrgUnitModel } from "@/models/OrgUnit";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  if (
    guard.user.hierarchyLevel > 4 &&
    guard.user.department !== "FINANCE" &&
    guard.user.department !== "HR_ADMIN"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const conn = await getCoreConnection();
    const PayrollTrackV2 = getPayrollTrackV2Model(conn);
    const OrgUnit = getOrgUnitModel(conn);

    const { searchParams } = new URL(req.url);
    const payPeriod =
      searchParams.get("payPeriod")?.trim() || new Date().toISOString().slice(0, 7);

    const [tracks, orgUnits] = await Promise.all([
      PayrollTrackV2.find({ tenantId: guard.user.tenantId, payPeriod })
        .sort({ employeeId: 1 })
        .lean(),
      OrgUnit.find({ tenantId: guard.user.tenantId }).select("_id name").lean(),
    ]);

    const deptMap = new Map(orgUnits.map((o) => [String(o._id), o.name]));
    const byDepartment = new Map<
      string,
      { department: string; headcount: number; gross: number; deductions: number; net: number }
    >();

    let totalGross = 0;
    let totalDeductions = 0;
    let totalNet = 0;
    let totalOvertime = 0;
    let totalLateDeductions = 0;

    for (const t of tracks) {
      const gross = Math.round(t.totalEarningsPaise / 100);
      const ded = Math.round(t.totalDeductionsPaise / 100);
      const net = Math.round(t.netPayPaise / 100);

      totalGross += gross;
      totalDeductions += ded;
      totalNet += net;
      totalOvertime += Math.round(t.overtimePayPaise / 100);
      totalLateDeductions += Math.round(t.lateDeductionPaise / 100);

      const deptName = t.orgUnitId
        ? deptMap.get(String(t.orgUnitId)) ?? "Unassigned"
        : "Unassigned";
      const d = byDepartment.get(deptName) ?? {
        department: deptName,
        headcount: 0,
        gross: 0,
        deductions: 0,
        net: 0,
      };
      d.headcount++;
      d.gross += gross;
      d.deductions += ded;
      d.net += net;
      byDepartment.set(deptName, d);
    }

    return NextResponse.json({
      payPeriod,
      summary: {
        headcount: tracks.length,
        totalGross,
        totalDeductions,
        totalNet,
        totalOvertime,
        totalLateDeductions,
      },
      departmentBreakdown: Array.from(byDepartment.values()),
      salaryRegister: tracks,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
