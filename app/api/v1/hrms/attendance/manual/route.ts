import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { ManualAttendanceMarkSchema } from "@/lib/hrms/dto/attendance.dto";
import {
  listUnmarkedEmployeesForDate,
  markManualAttendance,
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

    const date = searchParams.get("date")?.trim() || undefined;
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 10) || 10));
    const search = searchParams.get("search")?.trim() ?? "";
    const organizationName = searchParams.get("organizationName")?.trim() || undefined;
    const orgUnitId = searchParams.get("orgUnitId")?.trim() || undefined;
    const tier = searchParams.get("tier")?.trim() || undefined;

    const result = await listUnmarkedEmployeesForDate(conn, guard.user, {
      date,
      page,
      limit,
      search,
      organizationName,
      orgUnitId,
      tier,
    });

    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load unmarked list";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = ManualAttendanceMarkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid manual attendance payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const record = await markManualAttendance(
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
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
