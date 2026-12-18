import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { ToggleAttendanceSchema } from "@/lib/hrms/dto/attendance.dto";
import { toggleOrCheckoutAttendance } from "@/lib/hrms/services/attendance.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "update",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = ToggleAttendanceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid update payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const record = await toggleOrCheckoutAttendance(
      conn,
      guard.user,
      guard.correlationId,
      id,
      parsed.data
    );

    return NextResponse.json({
      record,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update attendance";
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
