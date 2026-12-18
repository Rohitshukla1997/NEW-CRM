import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { getPayslipModel } from "@/models/hrms/Payroll";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payslip",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const scope = await resolveHrmsScope(conn, guard.user, "Payslip", "list");
    const Payslip = getPayslipModel(conn);

    const { searchParams } = new URL(req.url);
    const payPeriod = searchParams.get("payPeriod")?.trim();
    const onlySelf = searchParams.get("self") === "true";

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
    };
    if (payPeriod) filter.payPeriod = payPeriod;

    if (onlySelf || guard.user.hierarchyLevel >= 7) {
      filter.userId = guard.user.id;
    } else if (!scope.isUnrestricted && guard.user.department !== "FINANCE" && guard.user.department !== "HR_ADMIN") {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }

    const payslips = await Payslip.find(filter)
      .sort({ payPeriod: -1, employeeId: 1 })
      .limit(100)
      .lean();

    return NextResponse.json({ payslips });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load payslips";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
