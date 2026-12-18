import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  getHelpdeskCommentModel,
  getHelpdeskConfigModel,
  getHelpdeskSavedReplyModel,
  getHelpdeskTicketModel,
} from "@/models/Helpdesk";
import { getUserModel } from "@/models/User";
import {
  applyAssignmentRules,
  ensureHelpdeskDefaults,
  generateNextTicketNumber,
  resolveSlaForTicket,
} from "@/lib/helpdesk/engine";

const CreateTicketSchema = z.object({
  subject: z.string().min(2),
  description: z.string().default(""),
  channel: z.enum(["EMAIL", "PORTAL", "PHONE", "MANUAL", "IMPORT"]).default("MANUAL"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  category: z.string().default("General"),
  subCategory: z.string().default(""),
  tags: z.array(z.string()).default([]),
  customerName: z.string().min(1),
  customerEmail: z.string().default(""),
  customerPhone: z.string().default(""),
  assignedTeam: z.string().optional(),
  assignedToId: z.string().optional().nullable(),
  assignedToName: z.string().optional(),
  customFields: z.record(z.string(), z.unknown()).default({}),
  supportEmailAddress: z.string().default(""),
});

const PatchTicketSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "REPLIED", "ON_HOLD", "RESOLVED", "CLOSED", "OVERDUE"]).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  assignedTeam: z.string().optional(),
  assignedToId: z.string().optional().nullable(),
  assignedToName: z.string().optional(),
  tags: z.array(z.string()).optional(),
  customFields: z.record(z.string(), z.unknown()).optional(),
  feedbackRating: z.number().min(1).max(5).optional(),
  feedbackComment: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);

  const Ticket = getHelpdeskTicketModel(conn);
  const Config = getHelpdeskConfigModel(conn);
  const SavedReply = getHelpdeskSavedReplyModel(conn);
  const User = getUserModel(conn);

  const sp = req.nextUrl.searchParams;
  const status = sp.get("status");
  const priority = sp.get("priority");
  const channel = sp.get("channel");
  const tag = sp.get("tag");
  const search = sp.get("search")?.trim();

  // Auto-flag breached SLA tickets
  const now = new Date();
  await Ticket.updateMany(
    {
      tenantId: guard.user.tenantId,
      status: { $in: ["OPEN", "REPLIED"] },
      resolutionDueAt: { $lt: now },
      slaBreached: false,
    },
    { $set: { slaBreached: true, status: "OVERDUE" } }
  );

  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (status && status !== "ALL") query.status = status;
  if (priority && priority !== "ALL") query.priority = priority;
  if (channel && channel !== "ALL") query.channel = channel;
  if (tag && tag !== "ALL") query.tags = tag;
  if (search) {
    query.$or = [
      { ticketNumber: { $regex: search, $options: "i" } },
      { subject: { $regex: search, $options: "i" } },
      { customerName: { $regex: search, $options: "i" } },
      { customerEmail: { $regex: search, $options: "i" } },
    ];
  }

  const [tickets, config, savedReplies, agents] = await Promise.all([
    Ticket.find(query).sort({ createdAt: -1 }).limit(200).lean(),
    Config.findOne({ tenantId: guard.user.tenantId }).lean(),
    SavedReply.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    User.find({ tenantId: guard.user.tenantId, isActive: { $ne: false } })
      .select("_id fullName email department hierarchyLevel")
      .limit(100)
      .lean(),
  ]);

  return NextResponse.json({ data: tickets, config, savedReplies, agents });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid ticket payload" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  await ensureHelpdeskDefaults(conn, guard.user.tenantId);

  const Ticket = getHelpdeskTicketModel(conn);
  const Comment = getHelpdeskCommentModel(conn);

  const data = parsed.data;
  const ticketNumber = await generateNextTicketNumber(conn, guard.user.tenantId);

  const auto = await applyAssignmentRules(conn, guard.user.tenantId, {
    channel: data.channel,
    priority: data.priority,
    category: data.category,
    subject: data.subject,
    description: data.description,
  });

  const effectivePriority = (auto.priorityOverride as typeof data.priority) || data.priority;
  const sla = await resolveSlaForTicket(conn, guard.user.tenantId, effectivePriority, data.category);

  const mergedTags = Array.from(new Set([...(data.tags || []), ...auto.addedTags]));

  const created = await Ticket.create({
    tenantId: guard.user.tenantId,
    ticketNumber,
    subject: data.subject,
    description: data.description,
    channel: data.channel,
    status: "OPEN",
    priority: effectivePriority,
    category: data.category,
    subCategory: data.subCategory,
    tags: mergedTags,
    customerName: data.customerName,
    customerEmail: data.customerEmail,
    customerPhone: data.customerPhone,
    assignedTeam: data.assignedTeam || auto.assignedTeam,
    assignedToId: data.assignedToId || auto.assignedToId || null,
    assignedToName: data.assignedToName || auto.assignedToName,
    slaPolicyId: sla.slaPolicyId,
    slaPolicyName: sla.slaPolicyName,
    firstResponseDueAt: sla.firstResponseDueAt,
    resolutionDueAt: sla.resolutionDueAt,
    customFields: data.customFields || {},
    supportEmailAddress: data.supportEmailAddress,
    createdById: guard.user.id,
    createdByName: guard.user.name,
    department: guard.user.department || "SUPPORT",
  });

  if (data.description) {
    await Comment.create({
      tenantId: guard.user.tenantId,
      ticketId: created._id,
      authorId: data.channel === "PORTAL" || data.channel === "EMAIL" ? null : guard.user.id,
      authorName: data.channel === "PORTAL" || data.channel === "EMAIL" ? data.customerName : guard.user.name,
      authorType: data.channel === "PORTAL" || data.channel === "EMAIL" ? "CUSTOMER" : "AGENT",
      isInternal: false,
      body: data.description,
      mentions: [],
      reactions: [],
    });
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid update" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Ticket = getHelpdeskTicketModel(conn);
  const existing = await Ticket.findOne({ _id: parsed.data.id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

  const now = new Date();
  const updates: Record<string, unknown> = {};

  if (parsed.data.status) {
    if (existing.status === "ON_HOLD" && parsed.data.status !== "ON_HOLD" && existing.onHoldStartedAt) {
      const mins = Math.max(0, Math.round((now.getTime() - new Date(existing.onHoldStartedAt).getTime()) / 60_000));
      updates.totalOnHoldMinutes = (existing.totalOnHoldMinutes || 0) + mins;
      updates.onHoldStartedAt = null;
    }
    if (parsed.data.status === "ON_HOLD" && existing.status !== "ON_HOLD") {
      updates.onHoldStartedAt = now;
    }
    if (parsed.data.status === "RESOLVED" && !existing.resolvedAt) {
      updates.resolvedAt = now;
    }
    if (parsed.data.status === "REPLIED" && !existing.firstRespondedAt) {
      updates.firstRespondedAt = now;
    }
    updates.status = parsed.data.status;
  }

  if (parsed.data.priority) updates.priority = parsed.data.priority;
  if (parsed.data.assignedTeam !== undefined) updates.assignedTeam = parsed.data.assignedTeam;
  if (parsed.data.assignedToId !== undefined) updates.assignedToId = parsed.data.assignedToId || null;
  if (parsed.data.assignedToName !== undefined) updates.assignedToName = parsed.data.assignedToName;
  if (parsed.data.tags !== undefined) updates.tags = parsed.data.tags;
  if (parsed.data.customFields !== undefined) updates.customFields = parsed.data.customFields;
  if (parsed.data.feedbackRating !== undefined) {
    updates.feedbackRating = parsed.data.feedbackRating;
    updates.feedbackComment = parsed.data.feedbackComment || "";
    updates.feedbackSubmittedAt = now;
  }

  const updated = await Ticket.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id is required" }, { status: 400 });

  const conn = await getCoreConnection();
  const Ticket = getHelpdeskTicketModel(conn);
  const Comment = getHelpdeskCommentModel(conn);

  await Promise.all([
    Ticket.deleteOne({ _id: id, tenantId: guard.user.tenantId }),
    Comment.deleteMany({ ticketId: id, tenantId: guard.user.tenantId }),
  ]);

  return NextResponse.json({ ok: true });
}
