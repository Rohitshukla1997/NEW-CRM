import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateLeaveTypeSchema } from "@/lib/hrms/dto/leave-holiday.dto";
import {
  createLeaveType,
  ensureDefaultLeaveTypes,
} from "@/lib/hrms/services/leave-holiday.service";
import { getLeaveTypeModel } from "@/models/hrms/LeaveHoliday";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    await ensureDefaultLeaveTypes(conn, guard.user.tenantId);
    const LeaveType = getLeaveTypeModel(conn);
    const types = await LeaveType.find({
      tenantId: guard.user.tenantId,
      isActive: true,
    })
      .sort({ code: 1 })
      .lean();
    return NextResponse.json({ types });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load leave types";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L4 HR/executives can create leave types" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = CreateLeaveTypeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid leave type" },
        { status: 400 }
      );
    }
    const conn = await getCoreConnection();
    const type = await createLeaveType(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ type }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create leave type";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
