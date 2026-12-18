import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import { ReviewLeaveSchema } from "@/lib/hrms/dto/leave-holiday.dto";
import { reviewLeaveApplication } from "@/lib/hrms/services/leave-holiday.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Leave",
    action: "approve",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = ReviewLeaveSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid leave review" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const application = await reviewLeaveApplication(
      conn,
      guard.user,
      guard.correlationId,
      id,
      parsed.data
    );

    return NextResponse.json({
      application,
      correlationId: guard.correlationId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to review leave";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("maker-checker")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
