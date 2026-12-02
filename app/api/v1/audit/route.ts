import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getAuditEventModel } from "@/models/AuditEvent";
import { guardApiRoute } from "@/lib/auth/policy";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "AuditEvent",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 20)));
  const search = (searchParams.get("search") ?? "").trim();
  const decision = (searchParams.get("decision") ?? "").trim();

  const conn = await getCoreConnection();
  const AuditEvent = getAuditEventModel(conn);

  const filter: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (decision === "ALLOW" || decision === "DENY") {
    filter.decision = decision;
  }
  if (search) {
    filter.$or = [
      { actorEmail: { $regex: search, $options: "i" } },
      { action: { $regex: search, $options: "i" } },
      { resourceType: { $regex: search, $options: "i" } },
      { reason: { $regex: search, $options: "i" } },
      { correlationId: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total] = await Promise.all([
    AuditEvent.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    AuditEvent.countDocuments(filter),
  ]);

  return NextResponse.json({
    data: rows,
    meta: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  });
}
