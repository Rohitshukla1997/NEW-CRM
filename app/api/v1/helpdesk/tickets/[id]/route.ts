import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  getHelpdeskCommentModel,
  getHelpdeskCustomerModel,
  getHelpdeskTicketModel,
} from "@/models/Helpdesk";
import { getUserModel } from "@/models/User";
import { toTicketSlug } from "@/lib/helpdesk/ui";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "read" });
    if (!guard.ok) return guard.response;

    const { id } = await context.params;
    const decoded = decodeURIComponent(id);
    const conn = await getCoreConnection();
    const Ticket = getHelpdeskTicketModel(conn);
    const Comment = getHelpdeskCommentModel(conn);
    const Customer = getHelpdeskCustomerModel(conn);

    let ticket = Types.ObjectId.isValid(decoded)
      ? await Ticket.findOne({ _id: decoded, tenantId: guard.user.tenantId }).lean()
      : null;

    if (!ticket) {
      ticket = await Ticket.findOne({ ticketNumber: decoded, tenantId: guard.user.tenantId }).lean();
    }

    if (!ticket) {
      const targetSlug = decoded.toLowerCase();
      const candidates = await Ticket.find({ tenantId: guard.user.tenantId })
        .sort({ createdAt: -1 })
        .limit(250)
        .lean();
      ticket = candidates.find((t) => toTicketSlug(t.subject) === targetSlug) || null;
    }

    if (!ticket) {
      return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
    }

    const User = getUserModel(conn);
    const [comments, customer, customerTicketCount, assignedToInfo] = await Promise.all([
      Comment.find({ tenantId: guard.user.tenantId, ticketId: ticket._id })
        .sort({ createdAt: 1 })
        .lean(),
      ticket.customerEmail
        ? Customer.findOne({ tenantId: guard.user.tenantId, email: ticket.customerEmail }).lean()
        : Promise.resolve(null),
      Ticket.countDocuments({
        tenantId: guard.user.tenantId,
        $or: [
          ...(ticket.customerEmail ? [{ customerEmail: ticket.customerEmail }] : []),
          { customerName: ticket.customerName },
        ],
      }),
      ticket.assignedToId
        ? User.findOne({ _id: ticket.assignedToId, tenantId: guard.user.tenantId })
            .select("_id name email department hierarchyLevel roleTitle")
            .lean()
        : Promise.resolve(null),
    ]);

    const firstResponseMinutes = ticket.firstRespondedAt
      ? Math.max(1, Math.round((new Date(ticket.firstRespondedAt).getTime() - new Date(ticket.createdAt).getTime()) / 60_000))
      : null;

    const resolutionMinutes = ticket.resolvedAt
      ? Math.max(1, Math.round((new Date(ticket.resolvedAt).getTime() - new Date(ticket.createdAt).getTime()) / 60_000))
      : null;

    return NextResponse.json({
      ticket,
      comments,
      customer,
      assignedToInfo,
      stats: {
        totalMessages: comments.length,
        agentReplies: comments.filter((c) => c.authorType === "AGENT" && !c.isInternal).length,
        internalNotes: comments.filter((c) => c.isInternal).length,
        customerMessages: comments.filter((c) => c.authorType === "CUSTOMER").length,
        firstResponseMinutes,
        resolutionMinutes,
        customerTicketCount,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load ticket 360 view" },
      { status: 500 }
    );
  }
}
