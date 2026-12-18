import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateEmployeeSchema } from "@/lib/hrms/dto/employee.dto";
import {
  listScopedEmployees,
  onboardEmployee,
} from "@/lib/hrms/services/employee.service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const { searchParams } = new URL(req.url);

    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 10) || 10));
    const search = searchParams.get("search")?.trim() ?? "";
    const status = searchParams.get("status")?.trim() ?? undefined;
    const employmentType = searchParams.get("employmentType")?.trim() ?? undefined;
    const organizationName = searchParams.get("organizationName")?.trim() ?? undefined;
    const orgUnitId = searchParams.get("orgUnitId")?.trim() ?? undefined;
    const sort = searchParams.get("sort")?.trim() ?? undefined;
    const order = searchParams.get("order") === "desc" ? "desc" : "asc";

    const result = await listScopedEmployees(conn, guard.user, {
      page,
      limit,
      search,
      status,
      employmentType,
      organizationName,
      orgUnitId,
      sort,
      order,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to list employees";
    if (message.toLowerCase().includes("forbidden") || message.toLowerCase().includes("policy")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    console.error("HRMS Employees GET error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Employee",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = CreateEmployeeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid employee payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const created = await onboardEmployee(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );

    return NextResponse.json(
      { employee: created, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to onboard employee";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("hierarchy") ||
      message.toLowerCase().includes("policy")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (
      message.toLowerCase().includes("already exists") ||
      message.toLowerCase().includes("required") ||
      message.toLowerCase().includes("invalid")
    ) {
      return NextResponse.json({ error: message }, { status: 400 });
    }
    console.error("HRMS Employees POST error:", err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
