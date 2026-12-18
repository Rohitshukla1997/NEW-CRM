import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateSalaryStructureSchema } from "@/lib/hrms/dto/payroll.dto";
import { createSalaryStructureV2 } from "@/lib/hrms/services/payroll.service";
import { getSalaryStructureModel } from "@/models/hrms/Payroll";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const SalaryStructure = getSalaryStructureModel(conn);
    const structures = await SalaryStructure.find({
      tenantId: guard.user.tenantId,
    })
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ structures });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load structures";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4 && guard.user.department !== "FINANCE" && guard.user.department !== "HR_ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: insufficient privileges to manage salary structures" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = CreateSalaryStructureSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid salary structure" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const structure = await createSalaryStructureV2(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ structure }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create structure";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
