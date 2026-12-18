import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskKbArticleModel } from "@/models/Helpdesk";
import { ensureHelpdeskDefaults } from "@/lib/helpdesk/engine";

const CreateKbSchema = z.object({
  title: z.string().min(3),
  category: z.string().default("Getting Started"),
  summary: z.string().default(""),
  content: z.string().min(5),
  isPublished: z.boolean().default(true),
  tags: z.array(z.string()).default([]),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);

  const Kb = getHelpdeskKbArticleModel(conn);
  const search = req.nextUrl.searchParams.get("search")?.trim();
  const category = req.nextUrl.searchParams.get("category");

  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (category && category !== "ALL") query.category = category;
  if (search) {
    query.$or = [
      { title: { $regex: search, $options: "i" } },
      { summary: { $regex: search, $options: "i" } },
      { content: { $regex: search, $options: "i" } },
    ];
  }

  const articles = await Kb.find(query).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data: articles });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateKbSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid article" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Kb = getHelpdeskKbArticleModel(conn);
  const slug = parsed.data.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const created = await Kb.create({
    tenantId: guard.user.tenantId,
    ...parsed.data,
    slug: `${slug}-${Date.now().toString().slice(-4)}`,
    authorName: guard.user.name,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const id = String(body.id || "");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const conn = await getCoreConnection();
  const Kb = getHelpdeskKbArticleModel(conn);

  if (body.vote === "yes") {
    const updated = await Kb.findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      { $inc: { helpfulYes: 1, views: 1 } },
      { returnDocument: "after" }
    ).lean();
    return NextResponse.json({ data: updated });
  }
  if (body.vote === "no") {
    const updated = await Kb.findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      { $inc: { helpfulNo: 1, views: 1 } },
      { returnDocument: "after" }
    ).lean();
    return NextResponse.json({ data: updated });
  }

  const updated = await Kb.findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: { isPublished: body.isPublished } },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id required" }, { status: 400 });

  const conn = await getCoreConnection();
  const Kb = getHelpdeskKbArticleModel(conn);
  await Kb.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
