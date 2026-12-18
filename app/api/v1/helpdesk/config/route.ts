import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskConfigModel } from "@/models/Helpdesk";
import { ensureHelpdeskDefaults } from "@/lib/helpdesk/engine";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);

  const Config = getHelpdeskConfigModel(conn);
  const config = await Config.findOne({ tenantId: guard.user.tenantId }).lean();
  return NextResponse.json({ data: config });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);
  const Config = getHelpdeskConfigModel(conn);

  const allowedKeys = [
    "supportEmail",
    "emailToTicketEnabled",
    "autoAcknowledgeEmail",
    "customFields",
    "fieldDependencies",
    "tags",
    "customViews",
    "permissions",
    "workflows",
    "erpNext",
  ];
  const updates: Record<string, unknown> = {};
  for (const k of allowedKeys) {
    if (body[k] !== undefined) updates[k] = body[k];
  }

  const updated = await Config.findOneAndUpdate(
    { tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after", upsert: true }
  ).lean();

  return NextResponse.json({ data: updated });
}
