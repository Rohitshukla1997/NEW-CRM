import { NextResponse, type NextRequest } from "next/server";
import { guardApiRoute } from "@/lib/auth/policy";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  CreateHrRequestSchema,
  ResolveHrRequestSchema,
} from "@/lib/hrms/dto/phase6.dto";
import { resolveHrmsScope } from "@/lib/hrms/scope";
import {
  resolveHrRequest,
  submitHrRequest,
} from "@/lib/hrms/services/phase6.service";
import { getHRRequestModel } from "@/models/hrms/HrOperations";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "HRRequest",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  try {
    const conn = await getCoreConnection();
    const scope = await resolveHrmsScope(conn, guard.user, "HRRequest", "list");
    const HRRequest = getHRRequestModel(conn);

    const filter: Record<string, unknown> = { tenantId: guard.user.tenantId };
    if (!scope.isUnrestricted) {
      filter.userId = { $in: Array.from(scope.visibleUserIds) };
    }

    const requests = await HRRequest.find(filter)
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
    return NextResponse.json({ requests });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to load requests";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "HRRequest",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const parsed = CreateHrRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid HR request" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const request = await submitHrRequest(
      conn,
      guard.user,
      guard.correlationId,
      parsed.data
    );
    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to submit request";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "HRRequest",
    action: "approve",
  });
  if (!guard.ok) return guard.response;

  try {
    const body = await req.json();
    const requestId = String(body?.requestId ?? "");
    if (!requestId) {
      return NextResponse.json({ error: "requestId is required" }, { status: 400 });
    }
    const parsed = ResolveHrRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid resolution" },
        { status: 400 }
      );
    }

    const conn = await getCoreConnection();
    const request = await resolveHrRequest(
      conn,
      guard.user,
      guard.correlationId,
      requestId,
      parsed.data
    );
    return NextResponse.json({ request });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to update request";
    if (
      message.toLowerCase().includes("forbidden") ||
      message.toLowerCase().includes("maker-checker")
    ) {
      return NextResponse.json({ error: message }, { status: 403 });
    }
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
