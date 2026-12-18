import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { CreateLeavePolicySchema } from "@/lib/hrms/dto/leave-holiday.dto";
import { createLeavePolicy } from "@/lib/hrms/services/leave-holiday.service";
import {
  getLeavePolicyModel,
  getLeavePolicyVersionModel,
} from "@/models/hrms/LeaveHoliday";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const LeavePolicy = getLeavePolicyModel(conn);
    const LeavePolicyVersion = getLeavePolicyVersionModel(conn);

    const [policies, versions] = await Promise.all([
      LeavePolicy.find({ tenantId: guard.user.tenantId })
        .sort({ createdAt: -1 })
        .lean(),
      LeavePolicyVersion.find({ tenantId: guard.user.tenantId })
        .sort({ createdAt: -1 })
        .limit(30)
        .lean(),
    ]);

    return NextResponse.json({ policies, versions });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load policies";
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
      { error: "Forbidden: only L0-L4 HR/Dept Heads can configure leave policies" },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const parsed = CreateLeavePolicySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid policy payload" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const policy = await createLeavePolicy(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ policy }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to create policy";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
