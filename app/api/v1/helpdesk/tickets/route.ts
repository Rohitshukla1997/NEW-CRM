import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  getHelpdeskCommentModel,
  getHelpdeskConfigModel,
  getHelpdeskCustomerModel,
  getHelpdeskSavedReplyModel,
  getHelpdeskTicketModel,
} from "@/models/Helpdesk";
import { getHelpdeskCategoryModel } from "@/models/HelpdeskCategory";
import { getUserModel } from "@/models/User";
import {
  applyAssignmentRules,
  ensureHelpdeskDefaults,
  generateNextTicketNumber,
  resolveSlaForTicket,
} from "@/lib/helpdesk/engine";
import {
  canAssignTicketTo,
  canUserAssignTickets,
  getAssignableUsersFilter,
  getTicketVisibilityFilter,
} from "@/lib/helpdesk/assignment";

const CreateTicketSchema = z.object({
  subject: z.string().min(2),
  description: z.string().default(""),
  channel: z.enum(["EMAIL", "PORTAL", "PHONE", "MANUAL", "IMPORT"]).default("MANUAL"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  category: z.string().default("General"),
  subCategory: z.string().default(""),
  tags: z.array(z.string()).default([]),
  customerId: z.string().optional().nullable(),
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
  subject: z.string().min(2).optional(),
  description: z.string().optional(),
  category: z.string().optional(),
  customerName: z.string().min(1).optional(),
  customerEmail: z.string().optional(),
  customerPhone: z.string().optional(),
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
  const startDate = sp.get("startDate")?.trim();
  const endDate = sp.get("endDate")?.trim();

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

  const visibilityFilter = getTicketVisibilityFilter(guard.user);
  const baseQuery: Record<string, unknown> = { ...visibilityFilter };
  if (priority && priority !== "ALL") baseQuery.priority = priority;
  if (channel && channel !== "ALL") baseQuery.channel = channel;
  if (tag && tag !== "ALL") baseQuery.tags = tag;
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
    if (Object.keys(dateFilter).length > 0) baseQuery.createdAt = dateFilter;
  }

  if (search) {
    const matchingUsers = await User.find({
      tenantId: guard.user.tenantId,
      $or: [
        { name: { $regex: search, $options: "i" } },
        { email: { $regex: search, $options: "i" } },
        { roleTitle: { $regex: search, $options: "i" } },
      ],
    })
      .select("_id")
      .limit(50)
      .lean();
    const matchingUserIds = matchingUsers.map((u) => u._id);

    baseQuery.$and = [
      {
        $or: [
          { ticketNumber: { $regex: search, $options: "i" } },
          { subject: { $regex: search, $options: "i" } },
          { customerName: { $regex: search, $options: "i" } },
          { customerEmail: { $regex: search, $options: "i" } },
          { customerPhone: { $regex: search, $options: "i" } },
          { assignedToName: { $regex: search, $options: "i" } },
          { createdByName: { $regex: search, $options: "i" } },
          ...(matchingUserIds.length > 0
            ? [{ assignedToId: { $in: matchingUserIds } }, { createdById: { $in: matchingUserIds } }]
            : []),
        ],
      },
    ];
  }

  const query: Record<string, unknown> = { ...baseQuery };
  if (status && status !== "ALL") query.status = status;

  const assignableFilter = getAssignableUsersFilter(guard.user);

  const [tickets, allMatchingStatuses, config, savedReplies, agents, categories] = await Promise.all([
    Ticket.find(query).sort({ createdAt: -1 }).limit(200).lean(),
    Ticket.find(baseQuery).select("status").lean(),
    Config.findOne({ tenantId: guard.user.tenantId }).lean(),
    SavedReply.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    assignableFilter
      ? User.find(assignableFilter)
          .select("_id name email department hierarchyLevel roleTitle managerId")
          .sort({ hierarchyLevel: 1, name: 1 })
          .limit(150)
          .lean()
      : Promise.resolve([]),
    getHelpdeskCategoryModel(conn)
      .find({ tenantId: guard.user.tenantId, isActive: { $ne: false } })
      .select("_id name description")
      .sort({ name: 1 })
      .lean(),
  ]);

  const Comment = getHelpdeskCommentModel(conn);
  const ticketIds = tickets.map((t) => t._id);
  const commentAgg = ticketIds.length
    ? await Comment.aggregate([
        { $match: { tenantId: guard.user.tenantId, ticketId: { $in: ticketIds } } },
        { $sort: { createdAt: -1 } },
        {
          $group: {
            _id: "$ticketId",
            replyCount: { $sum: 1 },
            latestBody: { $first: "$body" },
            latestAuthor: { $first: "$authorName" },
            latestAt: { $first: "$createdAt" },
          },
        },
      ])
    : [];

  const commentMap = new Map(commentAgg.map((c) => [String(c._id), c]));

  const userIds = Array.from(
    new Set(
      tickets
        .flatMap((t) => [t.createdById ? String(t.createdById) : null, t.assignedToId ? String(t.assignedToId) : null])
        .filter((x): x is string => Boolean(x))
    )
  );

  const ticketUsers = userIds.length
    ? await User.find({ _id: { $in: userIds }, tenantId: guard.user.tenantId })
        .select("_id name email hierarchyLevel roleTitle department")
        .lean()
    : [];
  const userMap = new Map(ticketUsers.map((u) => [String(u._id), u]));

  const enrichedTickets = tickets.map((t) => {
    const c = commentMap.get(String(t._id));
    const creator = t.createdById ? userMap.get(String(t.createdById)) : null;
    const assignee = t.assignedToId ? userMap.get(String(t.assignedToId)) : null;
    return {
      ...t,
      replyCount: c?.replyCount ?? 0,
      latestReply: c
        ? { body: c.latestBody, authorName: c.latestAuthor, createdAt: c.latestAt }
        : null,
      createdByInfo: creator
        ? {
            name: creator.name,
            email: creator.email,
            hierarchyLevel: creator.hierarchyLevel,
            roleTitle: creator.roleTitle,
            department: creator.department,
          }
        : {
            name: t.createdByName || "System",
            email: "",
            hierarchyLevel: null,
            roleTitle: "",
            department: t.department || "",
          },
      assignedToInfo: assignee
        ? {
            name: assignee.name,
            email: assignee.email,
            hierarchyLevel: assignee.hierarchyLevel,
            roleTitle: assignee.roleTitle,
            department: assignee.department,
          }
        : null,
    };
  });

  const statusCounts: Record<string, number> = {
    ALL: 0,
    OPEN: 0,
    REPLIED: 0,
    ON_HOLD: 0,
    RESOLVED: 0,
    OVERDUE: 0,
  };
  for (const row of allMatchingStatuses) {
    const key = String(row.status || "");
    statusCounts[key] = (statusCounts[key] || 0) + 1;
    statusCounts.ALL += 1;
  }

  return NextResponse.json({
    data: enrichedTickets,
    statusCounts,
    config,
    savedReplies,
    agents,
    categories,
    canAssign: canUserAssignTickets(guard.user),
    actorLevel: guard.user.hierarchyLevel,
  });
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
  const User = getUserModel(conn);

  let resolvedAssigneeId: string | null = data.assignedToId || null;
  let resolvedAssigneeName = data.assignedToName || "Unassigned";
  let resolvedDepartment = guard.user.department || "SUPPORT";

  if (resolvedAssigneeId) {
    const targetUser = await User.findOne({
      _id: resolvedAssigneeId,
      tenantId: guard.user.tenantId,
      isActive: { $ne: false },
    })
      .select("_id name hierarchyLevel department")
      .lean();
    if (!targetUser) {
      return NextResponse.json({ error: "Selected assignee not found" }, { status: 404 });
    }
    const check = canAssignTicketTo(guard.user, {
      hierarchyLevel: targetUser.hierarchyLevel ?? 7,
      department: targetUser.department ?? "",
    });
    if (!check.allowed) {
      return NextResponse.json({ error: check.reason || "Assignment forbidden" }, { status: 403 });
    }
    resolvedAssigneeName = targetUser.name;
    resolvedDepartment = targetUser.department || resolvedDepartment;
  }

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

  // Client Resolution, Deduplication & Auto-Creation in HelpdeskCustomer
  const Customer = getHelpdeskCustomerModel(conn);
  let resolvedCustomerId: string | null = data.customerId || null;
  let customerDoc = resolvedCustomerId
    ? await Customer.findOne({ _id: resolvedCustomerId, tenantId: guard.user.tenantId })
    : null;

  if (!customerDoc && (data.customerEmail.trim() || data.customerPhone.trim())) {
    const dedupOr: Record<string, unknown>[] = [];
    if (data.customerPhone.trim()) dedupOr.push({ phone: data.customerPhone.trim() });
    if (data.customerEmail.trim()) dedupOr.push({ email: data.customerEmail.trim() });
    customerDoc = await Customer.findOne({ tenantId: guard.user.tenantId, $or: dedupOr });
  }

  if (customerDoc) {
    resolvedCustomerId = String(customerDoc._id);
    const diff: Record<string, unknown> = {};
    if (data.customerName.trim() && data.customerName.trim() !== customerDoc.name) {
      diff.name = data.customerName.trim();
    }
    if (data.customerPhone.trim() && data.customerPhone.trim() !== customerDoc.phone) {
      diff.phone = data.customerPhone.trim();
    }
    if (data.customerEmail.trim() && data.customerEmail.trim() !== customerDoc.email) {
      diff.email = data.customerEmail.trim();
    }
    if (Object.keys(diff).length > 0) {
      await Customer.updateOne({ _id: customerDoc._id }, { $set: diff });
    }
  } else if (data.customerName.trim()) {
    const createdCustomer = await Customer.create({
      tenantId: guard.user.tenantId,
      name: data.customerName.trim(),
      email: data.customerEmail.trim(),
      phone: data.customerPhone.trim(),
      company: "",
      erpNextId: "",
      syncStatus: "LOCAL",
      notes: "Auto-created from Ticket Management",
    });
    resolvedCustomerId = String(createdCustomer._id);
  }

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
    customerId: resolvedCustomerId,
    customerName: data.customerName,
    customerEmail: data.customerEmail,
    customerPhone: data.customerPhone,
    assignedTeam: data.assignedTeam || auto.assignedTeam,
    assignedToId: resolvedAssigneeId || auto.assignedToId || null,
    assignedToName: resolvedAssigneeId ? resolvedAssigneeName : auto.assignedToName,
    slaPolicyId: sla.slaPolicyId,
    slaPolicyName: sla.slaPolicyName,
    firstResponseDueAt: sla.firstResponseDueAt,
    resolutionDueAt: sla.resolutionDueAt,
    customFields: data.customFields || {},
    supportEmailAddress: data.supportEmailAddress,
    createdById: guard.user.id,
    createdByName: guard.user.name,
    department: resolvedDepartment,
    statusHistory: [
      {
        fromStatus: "",
        toStatus: "OPEN",
        changedAt: new Date(),
        changedById: guard.user.id,
        changedByName: guard.user.name,
        durationFromPrevMs: 0,
      },
    ],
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
  let pushStatusHistory: Record<string, unknown> | null = null;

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
    if (parsed.data.status !== existing.status) {
      const lastEntry = existing.statusHistory?.length
        ? existing.statusHistory[existing.statusHistory.length - 1]
        : null;
      const prevTime = lastEntry?.changedAt ? new Date(lastEntry.changedAt) : new Date(existing.createdAt);
      const durationFromPrevMs = Math.max(0, now.getTime() - prevTime.getTime());
      pushStatusHistory = {
        fromStatus: existing.status,
        toStatus: parsed.data.status,
        changedAt: now,
        changedById: guard.user.id,
        changedByName: guard.user.name,
        durationFromPrevMs,
      };
    }
    updates.status = parsed.data.status;
  }

  if (parsed.data.subject !== undefined) updates.subject = parsed.data.subject;
  if (parsed.data.description !== undefined) updates.description = parsed.data.description;
  if (parsed.data.category !== undefined) updates.category = parsed.data.category;
  if (parsed.data.customerName !== undefined) updates.customerName = parsed.data.customerName;
  if (parsed.data.customerEmail !== undefined) updates.customerEmail = parsed.data.customerEmail;
  if (parsed.data.customerPhone !== undefined) updates.customerPhone = parsed.data.customerPhone;
  if (parsed.data.priority) updates.priority = parsed.data.priority;
  if (parsed.data.assignedTeam !== undefined) updates.assignedTeam = parsed.data.assignedTeam;

  let assignmentLogBody: string | null = null;
  if (parsed.data.assignedToId !== undefined) {
    if (parsed.data.assignedToId) {
      const User = getUserModel(conn);
      const targetUser = await User.findOne({
        _id: parsed.data.assignedToId,
        tenantId: guard.user.tenantId,
        isActive: { $ne: false },
      })
        .select("_id name hierarchyLevel department")
        .lean();
      if (!targetUser) {
        return NextResponse.json({ error: "Selected assignee not found" }, { status: 404 });
      }
      const check = canAssignTicketTo(guard.user, {
        hierarchyLevel: targetUser.hierarchyLevel ?? 7,
        department: targetUser.department ?? "",
      });
      if (!check.allowed) {
        return NextResponse.json({ error: check.reason || "Assignment forbidden" }, { status: 403 });
      }
      updates.assignedToId = targetUser._id;
      updates.assignedToName = targetUser.name;
      updates.department = targetUser.department || existing.department;
      if (String(existing.assignedToId || "") !== String(targetUser._id)) {
        assignmentLogBody = `Assigned to ${targetUser.name} (L${targetUser.hierarchyLevel} · ${targetUser.department}) by ${guard.user.name} (L${guard.user.hierarchyLevel}).`;
      }
    } else {
      if (!canUserAssignTickets(guard.user)) {
        return NextResponse.json({ error: "L7/L8 roles cannot unassign tickets." }, { status: 403 });
      }
      updates.assignedToId = null;
      updates.assignedToName = "Unassigned";
    }
  } else if (parsed.data.assignedToName !== undefined) {
    updates.assignedToName = parsed.data.assignedToName;
  }
  if (parsed.data.tags !== undefined) updates.tags = parsed.data.tags;
  if (parsed.data.customFields !== undefined) updates.customFields = parsed.data.customFields;
  if (parsed.data.feedbackRating !== undefined) {
    updates.feedbackRating = parsed.data.feedbackRating;
    updates.feedbackComment = parsed.data.feedbackComment || "";
    updates.feedbackSubmittedAt = now;
  }

  const updateOp: Record<string, unknown> = { $set: updates };
  if (pushStatusHistory) {
    updateOp.$push = { statusHistory: pushStatusHistory };
  }

  const updated = await Ticket.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    updateOp,
    { returnDocument: "after" }
  ).lean();

  if (assignmentLogBody && updated) {
    const Comment = getHelpdeskCommentModel(conn);
    await Comment.create({
      tenantId: guard.user.tenantId,
      ticketId: updated._id,
      authorId: guard.user.id,
      authorName: guard.user.name,
      authorType: "SYSTEM",
      isInternal: true,
      body: assignmentLogBody,
      mentions: [],
      reactions: [],
    });
  }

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
