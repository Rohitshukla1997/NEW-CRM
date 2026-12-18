import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { TransitionMonthlyTrackerSchema } from "@/lib/hrms/dto/attendance.dto";
import {
  getEmployeeDailyLog,
  syncMonthlyAttendanceTrackers,
  transitionMonthlyTracker,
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
    const month =
      searchParams.get("month")?.trim() || new Date().toISOString().slice(0, 7);
    const employeeProfileId = searchParams.get("employeeProfileId")?.trim();

    if (employeeProfileId) {
      const dailyLog = await getEmployeeDailyLog(
        conn,
        guard.user,
        employeeProfileId,
        month
      );
      return NextResponse.json(dailyLog);
    }

    const trackers = await syncMonthlyAttendanceTrackers(conn, guard.user, month);
    return NextResponse.json({ month, trackers });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load tracker";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "approve",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L4 HR/executives can finalize or lock monthly trackers" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const trackerId = String(body?.trackerId ?? "");
    if (!trackerId) {
      return NextResponse.json({ error: "trackerId is required" }, { status: 400 });
    }
    const parsed = TransitionMonthlyTrackerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const conn = await getCoreConnection();
    const tracker = await transitionMonthlyTracker(
      conn,
      guard.user,
      guard.correlationId,
      trackerId,
      parsed.data.action
    );
    return NextResponse.json({ tracker });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Transition failed";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
