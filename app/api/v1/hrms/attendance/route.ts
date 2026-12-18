import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  BulkAttendanceSchema,
  MarkAttendanceSchema,
} from "@/lib/hrms/dto/attendance.dto";
import {
  bulkMarkAttendance,
  listScopedAttendance,
  markSingleAttendance,
} from "@/lib/hrms/services/attendance.service";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const { searchParams } = new URL(req.url);

    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 10) || 10));
    const search = searchParams.get("search")?.trim() ?? "";
    const date = searchParams.get("date")?.trim() || undefined;
    const startDate = searchParams.get("startDate")?.trim() || undefined;
    const endDate = searchParams.get("endDate")?.trim() || undefined;
    const status = searchParams.get("status")?.trim() || undefined;
    const organizationName = searchParams.get("organizationName")?.trim() || undefined;
    const orgUnitId = searchParams.get("orgUnitId")?.trim() || undefined;
    const sort = searchParams.get("sort")?.trim() || undefined;
    const order = searchParams.get("order") === "asc" ? "asc" : "desc";

    const result = await listScopedAttendance(conn, guard.user, {
      page,
      limit,
      search,
      date,
      startDate,
      endDate,
      status,
      organizationName,
      orgUnitId,
      sort,
      order,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load attendance";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const conn = await getCoreConnection();

    if (Array.isArray(body?.employeeProfileIds)) {
      const parsed = BulkAttendanceSchema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid bulk payload" },
          { status: 400 }
        );
      }
      const results = await bulkMarkAttendance(
        conn,
        guard.user,
        guard.correlationId,
        parsed.data
      );
      return NextResponse.json({ results, correlationId: guard.correlationId });
    }

    const parsed = MarkAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid attendance payload" },
        { status: 400 }
      );
    }

    const record = await markSingleAttendance(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json(
      { record, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to mark attendance";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("locked")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
