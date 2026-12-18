import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateCorrectionSchema } from "@/lib/hrms/dto/attendance.dto";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { submitAttendanceCorrection } from "@/lib/hrms/services/attendance.service";
import { getAttendanceCorrectionModel } from "@/models/hrms/Attendance";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const scope = await resolveHrmsScope(conn, guard.user, "Attendance", "list");
    const AttendanceCorrection = getAttendanceCorrectionModel(conn);

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status")?.trim() || "ALL";
    const page = Math.max(1, Number(searchParams.get("page") ?? 1) || 1);
    const limit = Math.min(100, Math.max(1, Number(searchParams.get("limit") ?? 10) || 10));

    const filter: Record<string, unknown> = {
      tenantId: guard.user.tenantId,
    };
    if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }
    if (status !== "ALL") {
      filter.status = status;
    }

    const [corrections, total] = await Promise.all([
      AttendanceCorrection.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      AttendanceCorrection.countDocuments(filter),
    ]);

    return NextResponse.json({
      corrections,
      total,
      page,
      limit,
      pageCount: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load corrections";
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
    const parsed = CreateCorrectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid correction request" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const correction = await submitAttendanceCorrection(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );

    return NextResponse.json(
      { correction, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit correction";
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
