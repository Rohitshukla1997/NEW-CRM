import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCommentModel, getHelpdeskTicketModel } from "@/models/Helpdesk";
import { generateNextTicketNumber, resolveSlaForTicket } from "@/lib/helpdesk/engine";

const SplitMergeSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("MERGE"),
    targetTicketId: z.string().min(1),
    sourceTicketIds: z.array(z.string().min(1)).min(1),
  }),
  z.object({
    action: z.literal("SPLIT"),
    sourceTicketId: z.string().min(1),
    newSubject: z.string().min(2),
    newDescription: z.string().default(""),
  }),
]);

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = SplitMergeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid split/merge request" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Ticket = getHelpdeskTicketModel(conn);
  const Comment = getHelpdeskCommentModel(conn);

  if (parsed.data.action === "MERGE") {
    const { targetTicketId, sourceTicketIds } = parsed.data;
    const filteredSources = sourceTicketIds.filter((s) => s !== targetTicketId);
    if (filteredSources.length === 0) {
      return NextResponse.json({ error: "Select at least one different source ticket to merge" }, { status: 400 });
    }

    const target = await Ticket.findOne({ _id: targetTicketId, tenantId: guard.user.tenantId });
    if (!target) return NextResponse.json({ error: "Target ticket not found" }, { status: 404 });

    const sources = await Ticket.find({ _id: { $in: filteredSources }, tenantId: guard.user.tenantId });
    const mergedNumbers: string[] = [];

    for (const src of sources) {
      mergedNumbers.push(src.ticketNumber);
      await Comment.create({
        tenantId: guard.user.tenantId,
        ticketId: target._id,
        authorId: guard.user.id,
        authorName: guard.user.name,
        authorType: "SYSTEM",
        isInternal: true,
        body: `Merged ticket ${src.ticketNumber} ("${src.subject}") into ${target.ticketNumber}.`,
        mentions: [],
        reactions: [],
      });
      src.status = "CLOSED";
      src.mergedIntoTicketId = target._id;
      await src.save();
    }

    target.mergedFromTicketNumbers = Array.from(new Set([...(target.mergedFromTicketNumbers || []), ...mergedNumbers]));
    await target.save();

    return NextResponse.json({ data: target, mergedNumbers });
  }

  // SPLIT
  const src = await Ticket.findOne({ _id: parsed.data.sourceTicketId, tenantId: guard.user.tenantId });
  if (!src) return NextResponse.json({ error: "Source ticket not found" }, { status: 404 });

  const ticketNumber = await generateNextTicketNumber(conn, guard.user.tenantId);
  const sla = await resolveSlaForTicket(conn, guard.user.tenantId, src.priority, src.category);

  const created = await Ticket.create({
    tenantId: guard.user.tenantId,
    ticketNumber,
    subject: parsed.data.newSubject,
    description: parsed.data.newDescription || `Split from ${src.ticketNumber}: ${src.subject}`,
    channel: src.channel,
    status: "OPEN",
    priority: src.priority,
    category: src.category,
    subCategory: src.subCategory,
    tags: src.tags,
    customerId: src.customerId,
    customerName: src.customerName,
    customerEmail: src.customerEmail,
    customerPhone: src.customerPhone,
    assignedTeam: src.assignedTeam,
    assignedToId: src.assignedToId,
    assignedToName: src.assignedToName,
    slaPolicyId: sla.slaPolicyId,
    slaPolicyName: sla.slaPolicyName,
    firstResponseDueAt: sla.firstResponseDueAt,
    resolutionDueAt: sla.resolutionDueAt,
    splitFromTicketId: src._id,
    splitFromTicketNumber: src.ticketNumber,
    createdById: guard.user.id,
    createdByName: guard.user.name,
    department: src.department,
  });

  await Comment.create({
    tenantId: guard.user.tenantId,
    ticketId: src._id,
    authorId: guard.user.id,
    authorName: guard.user.name,
    authorType: "SYSTEM",
    isInternal: true,
    body: `Split new ticket ${created.ticketNumber} ("${created.subject}") from this ticket.`,
    mentions: [],
    reactions: [],
  });

  return NextResponse.json({ data: created }, { status: 201 });
}
