import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { GeneratePayrollV2Schema } from "@/lib/hrms/dto/payroll.dto";
import { generatePayrollTrackV2ForPeriod } from "@/lib/hrms/services/payroll.service";
import { getPayrollTrackV2Model } from "@/models/hrms/Payroll";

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
    return NextResponse.json(
      { error: "Forbidden: payroll requires L0-L4 or Finance/HR access" },
      { status: 403 }
    );
  }

  try {
    const conn = await getCoreConnection();
    const PayrollTrackV2 = getPayrollTrackV2Model(conn);
    const { searchParams } = new URL(req.url);
    const payPeriod = searchParams.get("payPeriod")?.trim();
    const status = searchParams.get("status")?.trim();

    const filter: Record<string, unknown> = { tenantId: guard.user.tenantId };
    if (payPeriod) filter.payPeriod = payPeriod;
    if (status && status !== "ALL") filter.status = status;

    const tracks = await PayrollTrackV2.find(filter)
      .sort({ payPeriod: -1, employeeId: 1 })
      .limit(200)
      .lean();

    return NextResponse.json({ tracks });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load payroll tracks";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (
    guard.user.hierarchyLevel > 4 &&
    guard.user.department !== "FINANCE" &&
    guard.user.department !== "HR_ADMIN"
  ) {
    return NextResponse.json(
      { error: "Forbidden: insufficient permissions to generate payroll" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = GeneratePayrollV2Schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid payroll payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const result = await generatePayrollTrackV2ForPeriod(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json(
      { ...result, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate payroll";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
