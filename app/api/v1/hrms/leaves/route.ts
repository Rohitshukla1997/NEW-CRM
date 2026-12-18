import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { ApplyLeaveSchema } from "@/lib/hrms/dto/leave-holiday.dto";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import { applyForLeave } from "@/lib/hrms/services/leave-holiday.service";
import { getLeaveApplicationModel } from "@/models/hrms/LeaveHoliday";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const scope = await resolveHrmsScope(conn, guard.user, "Leave", "list");
    const LeaveApplication = getLeaveApplicationModel(conn);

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
    if (status !== "ALL") filter.status = status;

    const [applications, total] = await Promise.all([
      LeaveApplication.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      LeaveApplication.countDocuments(filter),
    ]);

    return NextResponse.json({
      applications,
      total,
      page,
      limit,
      pageCount: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load leaves";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = ApplyLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid leave application" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const application = await applyForLeave(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );

    return NextResponse.json(
      { application, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to apply for leave";
    if (message.toLowerCase().includes("forbidden")) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
