import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateAttendancePolicySchema } from "@/lib/hrms/dto/attendance.dto";
import { createAttendancePolicy } from "@/lib/hrms/services/attendance.service";
import { getAttendancePolicyModel } from "@/models/hrms/Attendance";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const AttendancePolicy = getAttendancePolicyModel(conn);
    const policies = await AttendancePolicy.find({
      tenantId: guard.user.tenantId,
    })
      .sort({ createdAt: -1 })
      .lean();
    return NextResponse.json({ policies });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load policies";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json(
      { error: "Forbidden: only L0-L4 executives/HR can configure attendance policies" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = CreateAttendancePolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid policy payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const policy = await createAttendancePolicy(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json(
      { policy, correlationId: guard.correlationId },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create policy";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const id = String(body?.id ?? "");
    if (!id) {
      return NextResponse.json({ error: "Policy id is required" }, { status: 400 });
    }
    const conn = await getCoreConnection();
    const AttendancePolicy = getAttendancePolicyModel(conn);
    const updated = await AttendancePolicy.findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      { $set: { isActive: Boolean(body.isActive) } },
      { new: true }
    ).lean();
    if (!updated) {
      return NextResponse.json({ error: "Policy not found" }, { status: 404 });
    }
    return NextResponse.json({ policy: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update policy";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Attendance",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  if (guard.user.hierarchyLevel > 4) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id")?.trim();
    if (!id) {
      return NextResponse.json({ error: "id is required" }, { status: 400 });
    }
    const conn = await getCoreConnection();
    const AttendancePolicy = getAttendancePolicyModel(conn);
    await AttendancePolicy.deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Delete failed";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
