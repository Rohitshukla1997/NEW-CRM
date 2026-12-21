import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getHelpdeskCommentModel, getHelpdeskTicketModel } from "@/models/Helpdesk";
import { getTicketVisibilityFilter } from "@/lib/helpdesk/assignment";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "SupportTicket", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Ticket = getHelpdeskTicketModel(conn);
  const Comment = getHelpdeskCommentModel(conn);

  const sp = req.nextUrl.searchParams;
  const status = sp.get("status");
  const priority = sp.get("priority");
  const startDate = sp.get("startDate")?.trim();
  const endDate = sp.get("endDate")?.trim();
  const search = sp.get("search")?.trim();

  const visibility = getTicketVisibilityFilter(guard.user);
  const query: Record<string, unknown> = { ...visibility };
  if (status && status !== "ALL") query.status = status;
  if (priority && priority !== "ALL") query.priority = priority;
  if (startDate || endDate) {
    const dateFilter: Record<string, Date> = {};
    if (startDate) {
      const s = new Date(`${startDate}T00:00:00.000`);
      if (!isNaN(s.getTime())) dateFilter.$gte = s;
    }
    if (endDate) {
      const e = new Date(`${endDate}T23:59:59.999`);
      if (!isNaN(e.getTime())) dateFilter.$lte = e;
    }
    if (Object.keys(dateFilter).length > 0) query.createdAt = dateFilter;
  }
  if (search) {
    query.$and = [
      {
        $or: [
          { ticketNumber: { $regex: search, $options: "i" } },
          { subject: { $regex: search, $options: "i" } },
          { customerName: { $regex: search, $options: "i" } },
          { assignedToName: { $regex: search, $options: "i" } },
        ],
      },
    ];
  }

  const tenantObjId = Types.ObjectId.isValid(guard.user.tenantId)
    ? new Types.ObjectId(guard.user.tenantId)
    : guard.user.tenantId;

  const [tickets, commentStats] = await Promise.all([
    Ticket.find(query).sort({ createdAt: -1 }).lean(),
    Comment.aggregate([
      { $match: { tenantId: tenantObjId } },
      {
        $group: {
          _id: "$ticketId",
          customerMessages: { $sum: { $cond: [{ $eq: ["$authorType", "CUSTOMER"] }, 1, 0] } },
          agentReplies: {
            $sum: {
              $cond: [{ $and: [{ $eq: ["$authorType", "AGENT"] }, { $eq: ["$isInternal", false] }] }, 1, 0],
            },
          },
          internalComments: { $sum: { $cond: [{ $eq: ["$isInternal", true] }, 1, 0] } },
        },
      },
    ]),
  ]);

  const commentMap = new Map(commentStats.map((c) => [String(c._id), c]));

  const total = tickets.length;
  const pending = tickets.filter((t) => ["OPEN", "REPLIED", "ON_HOLD"].includes(t.status)).length;
  const overdue = tickets.filter((t) => t.status === "OVERDUE" || t.slaBreached).length;
  const resolved = tickets.filter((t) => t.status === "RESOLVED" || t.status === "CLOSED").length;
  const slaCompliant = total > 0 ? Math.round(((total - overdue) / total) * 100) : 100;

  let firstResponseSum = 0;
  let firstResponseCount = 0;
  let resolutionSum = 0;
  let resolutionCount = 0;

  const statusBreakdown: Record<string, number> = {};
  const priorityBreakdown: Record<string, number> = {};
  const channelBreakdown: Record<string, number> = {};
  const agentWorkload: Record<string, number> = {};

  const perTicketAnalytics = tickets.slice(0, 100).map((t) => {
    statusBreakdown[t.status] = (statusBreakdown[t.status] || 0) + 1;
    priorityBreakdown[t.priority] = (priorityBreakdown[t.priority] || 0) + 1;
    channelBreakdown[t.channel] = (channelBreakdown[t.channel] || 0) + 1;
    agentWorkload[t.assignedToName || "Unassigned"] = (agentWorkload[t.assignedToName || "Unassigned"] || 0) + 1;

    const frMins = t.firstRespondedAt
      ? Math.max(1, Math.round((new Date(t.firstRespondedAt).getTime() - new Date(t.createdAt).getTime()) / 60_000))
      : null;
    if (frMins !== null) {
      firstResponseSum += frMins;
      firstResponseCount += 1;
    }

    const resMins = t.resolvedAt
      ? Math.max(1, Math.round((new Date(t.resolvedAt).getTime() - new Date(t.createdAt).getTime()) / 60_000))
      : null;
    if (resMins !== null) {
      resolutionSum += resMins;
      resolutionCount += 1;
    }

    const cs = commentMap.get(String(t._id));
    return {
      _id: t._id,
      ticketNumber: t.ticketNumber,
      subject: t.subject,
      status: t.status,
      priority: t.priority,
      assignedToName: t.assignedToName,
      firstResponseMinutes: frMins,
      resolutionTimestamp: t.resolvedAt || null,
      resolutionMinutes: resMins,
      customerMessages: cs?.customerMessages ?? 0,
      agentReplies: cs?.agentReplies ?? 0,
      internalComments: cs?.internalComments ?? 0,
      timeOnHoldMinutes: t.totalOnHoldMinutes ?? 0,
      slaBreached: t.slaBreached,
    };
  });

  const avgFirstResponseMinutes = firstResponseCount > 0 ? Math.round(firstResponseSum / firstResponseCount) : 0;
  const avgResolutionMinutes = resolutionCount > 0 ? Math.round(resolutionSum / resolutionCount) : 0;

  return NextResponse.json({
    summary: {
      total,
      pending,
      overdue,
      resolved,
      slaCompliant,
      avgFirstResponseMinutes,
      avgResolutionMinutes,
    },
    breakdowns: {
      status: statusBreakdown,
      priority: priorityBreakdown,
      channel: channelBreakdown,
      agent: agentWorkload,
    },
    perTicketAnalytics,
  });
}
