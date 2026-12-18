import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskSavedReplyModel } from "@/models/Helpdesk";
import { ensureHelpdeskDefaults } from "@/lib/helpdesk/engine";

const CreateSavedReplySchema = z.object({
  title: z.string().min(2),
  shortcut: z.string().default(""),
  category: z.string().default("General"),
  body: z.string().min(2),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);
  const SavedReply = getHelpdeskSavedReplyModel(conn);
  const items = await SavedReply.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data: items });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateSavedReplySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid saved reply" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const SavedReply = getHelpdeskSavedReplyModel(conn);
  const created = await SavedReply.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    createdByName: guard.user.name,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const conn = await getCoreConnection();
  const SavedReply = getHelpdeskSavedReplyModel(conn);
  await SavedReply.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
