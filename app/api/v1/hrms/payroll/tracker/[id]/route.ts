import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  OverridePayrollV2Schema,
  TransitionPayrollV2Schema,
} from "@/lib/hrms/dto/payroll.dto";
import {
  overridePayrollTrackV2,
  transitionPayrollTrackV2,
} from "@/lib/hrms/services/payroll.service";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const guard = await guardApiRoute(req, {
    resourceType: "Payroll",
    action: "pay",
    resourceId: id,
  });
  if (!guard.ok) return guard.response;

  if (
    guard.user.hierarchyLevel > 4 &&
    guard.user.department !== "FINANCE" &&
    guard.user.department !== "HR_ADMIN"
  ) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const conn = await getCoreConnection();

    if (body?.action) {
      const parsed = TransitionPayrollV2Schema.safeParse(body);
      if (!parsed.success) {
        return NextResponse.json(
          { error: parsed.error.issues[0]?.message ?? "Invalid transition payload" },
          { status: 400 }
        );
      }
      const track = await transitionPayrollTrackV2(
        conn,
        guard.user,
        guard.correlationId,
        id,
        parsed.data
      );
      return NextResponse.json({ track, correlationId: guard.correlationId });
    }

    const parsedOverride = OverridePayrollV2Schema.safeParse(body);
    if (!parsedOverride.success) {
      return NextResponse.json(
        { error: parsedOverride.error.issues[0]?.message ?? "Invalid override payload" },
        { status: 400 }
      );
    }

    const track = await overridePayrollTrackV2(
      conn,
      guard.user,
      guard.correlationId,
      id,
      parsedOverride.data
    );
    return NextResponse.json({ track, correlationId: guard.correlationId });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update payroll";
    if (message.toLowerCase().includes("conflict")) {
      return NextResponse.json({ error: message }, { status: 409 });
    }
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("maker-checker") ||
      message.toLowerCase().includes("immutable")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    if (message.toLowerCase().includes("not found")) {
      return NextResponse.json({ error: message }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
