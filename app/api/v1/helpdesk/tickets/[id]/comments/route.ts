import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCommentModel, getHelpdeskTicketModel } from "@/models/Helpdesk";

const CreateCommentSchema = z.object({
  body: z.string().min(1),
  isInternal: z.boolean().default(false),
  authorType: z.enum(["AGENT", "CUSTOMER", "SYSTEM"]).default("AGENT"),
  mentions: z.array(z.string()).default([]),
});

const ReactionSchema = z.object({
  commentId: z.string().min(1),
  emoji: z.string().min(1),
});

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "read" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const conn = await getCoreConnection();
  const Comment = getHelpdeskCommentModel(conn);

  const comments = await Comment.find({
    tenantId: guard.user.tenantId,
    ticketId: id,
  })
    .sort({ createdAt: 1 })
    .lean();

  return NextResponse.json({ data: comments });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = CreateCommentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Comment body is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Ticket = getHelpdeskTicketModel(conn);
  const Comment = getHelpdeskCommentModel(conn);

  const ticket = await Ticket.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!ticket) return NextResponse.json({ error: "Ticket not found" }, { status: 404 });

  // Extract @mentions automatically as well
  const autoMentions = Array.from(parsed.data.body.matchAll(/@([A-Za-z0-9._-]+)/g)).map((m) => m[1]);
  const mentions = Array.from(new Set([...(parsed.data.mentions || []), ...autoMentions]));

  const created = await Comment.create({
    tenantId: guard.user.tenantId,
    ticketId: id,
    authorId: guard.user.id,
    authorName: guard.user.name,
    authorType: parsed.data.authorType,
    isInternal: parsed.data.isInternal,
    body: parsed.data.body,
    mentions,
    reactions: [],
  });

  // Update ticket firstRespondedAt & status on public agent reply
  if (!parsed.data.isInternal && parsed.data.authorType === "AGENT") {
    const now = new Date();
    const updateFields: Record<string, unknown> = {};
    if (!ticket.firstRespondedAt) updateFields.firstRespondedAt = now;
    const updateOp: Record<string, unknown> = {};
    if (ticket.status === "OPEN" || ticket.status === "OVERDUE") {
      updateFields.status = "REPLIED";
      const lastEntry = ticket.statusHistory?.length
        ? ticket.statusHistory[ticket.statusHistory.length - 1]
        : null;
      const prevTime = lastEntry?.changedAt ? new Date(lastEntry.changedAt) : new Date(ticket.createdAt);
      updateOp.$push = {
        statusHistory: {
          fromStatus: ticket.status,
          toStatus: "REPLIED",
          changedAt: now,
          changedById: guard.user.id,
          changedByName: guard.user.name,
          durationFromPrevMs: Math.max(0, now.getTime() - prevTime.getTime()),
        },
      };
    }
    if (Object.keys(updateFields).length > 0) {
      updateOp.$set = updateFields;
      await Ticket.updateOne({ _id: id }, updateOp);
    }
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const body = await req.json();
  const parsed = ReactionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid reaction" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Comment = getHelpdeskCommentModel(conn);
  const comment = await Comment.findOne({
    _id: parsed.data.commentId,
    ticketId: id,
    tenantId: guard.user.tenantId,
  });
  if (!comment) return NextResponse.json({ error: "Comment not found" }, { status: 404 });

  const idx = comment.reactions.findIndex(
    (r) => r.emoji === parsed.data.emoji && r.userId === guard.user.id
  );
  if (idx >= 0) {
    comment.reactions.splice(idx, 1);
  } else {
    comment.reactions.push({
      emoji: parsed.data.emoji,
      userId: guard.user.id,
      userName: guard.user.name,
    });
  }
  await comment.save();

  return NextResponse.json({ data: comment });
}
