import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { runAutoAbsentForDate } from "@/lib/hrms/services/attendance.service";

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L4 HR/executives can run end-of-day auto-absent" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const targetDate =
      typeof body?.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
        ? body.date
        : undefined;

    const conn = await getCoreConnection();
    const result = await runAutoAbsentForDate(
      conn,
      guard.user,
      guard.correlationId,
      targetDate
    );

    return NextResponse.json({
      ...result,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Auto-absent failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
