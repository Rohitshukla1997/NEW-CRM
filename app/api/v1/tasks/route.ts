import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTaskModel, getTaskSectionModel } from "@/models/Task";
import { guardApiRoute } from "@/lib/auth/policy";
import { getTaskHierarchyContext } from "@/lib/tasks/hierarchy";

const CreateTaskSchema = z.object({
  taskMode: z.enum(["ASSIGN", "SELF"]).default("ASSIGN"),
  sectionId: z.string().optional().default(""),
  title: z.string().min(2, "Task title must be at least 2 characters").max(160),
  description: z.string().max(1000).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  assigneeId: z.string().optional().default(""),
  dueAt: z.string().optional(),
  dueHours: z.number().int().min(1).max(24 * 365).default(24),
  requireImage: z.boolean().default(false),
});

const PatchTaskSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "OVERDUE", "CANCELLED"]).optional(),
  completionNote: z.string().max(500).optional(),
  title: z.string().min(2).max(160).optional(),
  description: z.string().max(1000).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  sectionId: z.string().optional(),
  assigneeId: z.string().optional(),
  dueAt: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const sectionId = (searchParams.get("sectionId") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const priority = (searchParams.get("priority") ?? "").trim();
  const scopeFilter = (searchParams.get("scopeFilter") ?? "all").trim();
  const targetUserId = (searchParams.get("targetUserId") ?? "").trim();
  const selfOnly = searchParams.get("selfOnly") === "true";
  const projectOnly = searchParams.get("projectOnly") === "true";

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);
  const ctx = await getTaskHierarchyContext(conn, guard.user);
  const actorLevel = guard.user.hierarchyLevel ?? 7;

  const filter: Record<string, unknown> = { tenantId: new Types.ObjectId(guard.user.tenantId) };

  // Build allowed user IDs for optional cascading hierarchy targetUserId filter
  let targetTreeObjectIds: Types.ObjectId[] | null = null;
  if (targetUserId && targetUserId !== "ALL" && Types.ObjectId.isValid(targetUserId)) {
    const isAllowedTarget =
      actorLevel <= 2 ||
      targetUserId === guard.user.id ||
      ctx.visibleUserIds.has(targetUserId);

    if (!isAllowedTarget) {
      return NextResponse.json(
        { error: "Forbidden: selected user is outside your hierarchy scope" },
        { status: 403 }
      );
    }

    // Collect selected user + all their downstream subordinates
    const childrenByManager = new Map<string, string[]>();
    for (const u of ctx.eligibleAssignees) {
      if (!u.managerId) continue;
      const arr = childrenByManager.get(u.managerId) ?? [];
      arr.push(u.id);
      childrenByManager.set(u.managerId, arr);
    }
    const treeIds = new Set<string>([targetUserId]);
    const queue = [targetUserId];
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const childId of childrenByManager.get(curr) ?? []) {
        if (!treeIds.has(childId)) {
          treeIds.add(childId);
          queue.push(childId);
        }
      }
    }
    targetTreeObjectIds = Array.from(treeIds).map((id) => new Types.ObjectId(id));
  }

  // Scope visibility
  if (selfOnly) {
    filter.assigneeId = new Types.ObjectId(guard.user.id);
    filter.assignedById = new Types.ObjectId(guard.user.id);
  } else if (targetTreeObjectIds) {
    filter.$or = [
      { assigneeId: { $in: targetTreeObjectIds } },
      { assignedById: { $in: targetTreeObjectIds } },
    ];
  } else if (scopeFilter === "assigned_to_me") {
    filter.assigneeId = new Types.ObjectId(guard.user.id);
  } else if (scopeFilter === "assigned_by_me") {
    filter.assignedById = new Types.ObjectId(guard.user.id);
  } else if (actorLevel > 2) {
    const visibleIds = Array.from(ctx.visibleUserIds).map((id) => new Types.ObjectId(id));
    filter.$or = [
      { assigneeId: { $in: visibleIds } },
      { assignedById: { $in: visibleIds } },
      { createdBy: { $in: visibleIds } },
    ];
  }

  if (sectionId && sectionId !== "ALL" && Types.ObjectId.isValid(sectionId)) {
    filter.sectionId = new Types.ObjectId(sectionId);
  } else if (projectOnly) {
    filter.sectionId = { $ne: null };
  }
  if (status && status !== "ALL") {
    filter.status = status;
  }
  if (priority && priority !== "ALL") {
    filter.priority = priority;
  }
  if (search) {
    const searchClauses = [
      { title: { $regex: search, $options: "i" } },
      { sectionName: { $regex: search, $options: "i" } },
      { assigneeName: { $regex: search, $options: "i" } },
      { assignedByName: { $regex: search, $options: "i" } },
      { department: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  // Stats base filter (ignoring status/priority/search so KPI cards reflect current scope/target)
  const statsFilter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
  };
  if (selfOnly) {
    statsFilter.assigneeId = new Types.ObjectId(guard.user.id);
    statsFilter.assignedById = new Types.ObjectId(guard.user.id);
  } else if (targetTreeObjectIds) {
    statsFilter.$or = [
      { assigneeId: { $in: targetTreeObjectIds } },
      { assignedById: { $in: targetTreeObjectIds } },
    ];
  } else if (sectionId && sectionId !== "ALL" && Types.ObjectId.isValid(sectionId)) {
    statsFilter.sectionId = new Types.ObjectId(sectionId);
  } else if (projectOnly) {
    statsFilter.sectionId = { $ne: null };
  } else if (actorLevel > 2) {
    const visibleIds = Array.from(ctx.visibleUserIds).map((id) => new Types.ObjectId(id));
    statsFilter.$or = [
      { assigneeId: { $in: visibleIds } },
      { assignedById: { $in: visibleIds } },
      { createdBy: { $in: visibleIds } },
    ];
  }

  const [rows, total, statsAgg] = await Promise.all([
    Task.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Task.countDocuments(filter),
    Task.aggregate<{ _id: string; count: number }>([
      { $match: statsFilter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const statusMap = new Map(statsAgg.map((s) => [s._id, s.count]));
  const stats = {
    total: Array.from(statusMap.values()).reduce((a, b) => a + b, 0),
    pending: statusMap.get("PENDING") ?? 0,
    inProgress: statusMap.get("IN_PROGRESS") ?? 0,
    completed: statusMap.get("COMPLETED") ?? 0,
    overdue: statusMap.get("OVERDUE") ?? 0,
  };

  return NextResponse.json({ data: rows, meta: { total }, stats });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const actorLevel = guard.user.hierarchyLevel ?? 7;

  const body = await req.json();
  const parsed = CreateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task payload" },
      { status: 400 }
    );
  }

  const isSelfTask = parsed.data.taskMode === "SELF";
  if (!isSelfTask && actorLevel > 6) {
    return NextResponse.json(
      { error: "Staff (L7) cannot assign tasks to others. Use Self Task mode instead." },
      { status: 403 }
    );
  }

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);
  const TaskSection = getTaskSectionModel(conn);

  let sectionDoc: { _id: Types.ObjectId; name: string; organizationName?: string; orgUnitId?: Types.ObjectId | null; department?: string } | null = null;
  if (parsed.data.sectionId && Types.ObjectId.isValid(parsed.data.sectionId)) {
    sectionDoc = await TaskSection.findOne({
      _id: parsed.data.sectionId,
      tenantId: guard.user.tenantId,
      isActive: true,
    }).lean();
  }

  if (!isSelfTask && !sectionDoc) {
    // Section is optional; fall back to General when not provided
  }

  const dueDate = parsed.data.dueAt
    ? new Date(parsed.data.dueAt)
    : new Date(Date.now() + parsed.data.dueHours * 3600 * 1000);

  if (isSelfTask) {
    const created = await Task.create({
      tenantId: guard.user.tenantId,
      sectionId: sectionDoc?._id ?? null,
      sectionName: sectionDoc?.name ?? "Self Tasks",
      title: parsed.data.title.trim(),
      description: parsed.data.description?.trim() ?? "",
      organizationName: guard.user.orgUnitName ?? sectionDoc?.organizationName ?? "",
      orgUnitId: guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
        ? new Types.ObjectId(guard.user.orgUnitId)
        : (sectionDoc?.orgUnitId ?? null),
      department: guard.user.department || sectionDoc?.department || "OPERATIONS",
      priority: parsed.data.priority,
      status: "PENDING",
      assigneeId: new Types.ObjectId(guard.user.id),
      assigneeName: guard.user.name,
      assigneeEmail: guard.user.email,
      assigneeRoleTitle: guard.user.roleTitle,
      assigneeHierarchyLevel: actorLevel,
      assignedById: new Types.ObjectId(guard.user.id),
      assignedByName: guard.user.name,
      assignedByHierarchyLevel: actorLevel,
      dueAt: Number.isNaN(dueDate.getTime())
        ? new Date(Date.now() + 24 * 3600 * 1000)
        : dueDate,
      proofConfig: {
        requireImage: parsed.data.requireImage,
        requireAudio: false,
        requireVideo: false,
      },
      createdBy: new Types.ObjectId(guard.user.id),
    });

    return NextResponse.json({ data: created }, { status: 201 });
  }

  const ctx = await getTaskHierarchyContext(conn, guard.user);

  // Enforce upper -> lower role assignment rule
  const targetAssignee = ctx.eligibleAssignees.find((a) => a.id === parsed.data.assigneeId);
  if (!targetAssignee) {
    return NextResponse.json(
      {
        error:
          "Hierarchy violation: You can only assign tasks to lower-level roles (strictly below your hierarchy level) within your scope.",
      },
      { status: 403 }
    );
  }

  const created = await Task.create({
    tenantId: guard.user.tenantId,
    sectionId: sectionDoc?._id ?? null,
    sectionName: sectionDoc?.name ?? "General",
    title: parsed.data.title.trim(),
    description: parsed.data.description?.trim() ?? "",
    organizationName: targetAssignee.orgUnitName || sectionDoc?.organizationName || "",
    orgUnitId: targetAssignee.orgUnitId ? new Types.ObjectId(targetAssignee.orgUnitId) : sectionDoc?.orgUnitId ?? null,
    department: targetAssignee.department || sectionDoc?.department || "OPERATIONS",
    priority: parsed.data.priority,
    status: "PENDING",
    assigneeId: new Types.ObjectId(targetAssignee.id),
    assigneeName: targetAssignee.name,
    assigneeEmail: targetAssignee.email,
    assigneeRoleTitle: targetAssignee.roleTitle,
    assigneeHierarchyLevel: targetAssignee.hierarchyLevel,
    assignedById: new Types.ObjectId(guard.user.id),
    assignedByName: guard.user.name,
    assignedByHierarchyLevel: actorLevel,
    dueAt: Number.isNaN(dueDate.getTime())
      ? new Date(Date.now() + 24 * 3600 * 1000)
      : dueDate,
    proofConfig: {
      requireImage: parsed.data.requireImage,
      requireAudio: false,
      requireVideo: false,
    },
    createdBy: new Types.ObjectId(guard.user.id),
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task update" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);
  const existing = await Task.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
  });

  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const ctx = await getTaskHierarchyContext(conn, guard.user);
  const actorId = guard.user.id;
  const actorLevel = guard.user.hierarchyLevel ?? 7;

  const isAssignee = existing.assigneeId && String(existing.assigneeId) === actorId;
  const isCreator =
    (existing.assignedById && String(existing.assignedById) === actorId) ||
    (existing.createdBy && String(existing.createdBy) === actorId);
  const isUpperManager =
    actorLevel <= 2 ||
    (existing.assigneeId && ctx.visibleUserIds.has(String(existing.assigneeId)) && actorLevel < existing.assigneeHierarchyLevel);

  if (!isAssignee && !isCreator && !isUpperManager) {
    return NextResponse.json(
      { error: "Forbidden: you do not have permission to update this task" },
      { status: 403 }
    );
  }

  const editingDetails =
    parsed.data.title !== undefined ||
    parsed.data.description !== undefined ||
    parsed.data.priority !== undefined ||
    parsed.data.sectionId !== undefined ||
    parsed.data.assigneeId !== undefined ||
    parsed.data.dueAt !== undefined;

  if (editingDetails && !isCreator && !isUpperManager) {
    return NextResponse.json(
      { error: "Forbidden: only the task creator or an upper role can edit task details" },
      { status: 403 }
    );
  }

  if (parsed.data.status !== undefined) {
    existing.status = parsed.data.status;
    existing.completedAt = parsed.data.status === "COMPLETED" ? new Date() : null;
  }
  if (parsed.data.completionNote !== undefined) {
    existing.completionNote = parsed.data.completionNote.trim();
  }
  if (parsed.data.title !== undefined) existing.title = parsed.data.title.trim();
  if (parsed.data.description !== undefined) existing.description = parsed.data.description.trim();
  if (parsed.data.priority !== undefined) existing.priority = parsed.data.priority;
  if (parsed.data.dueAt !== undefined) {
    const d = new Date(parsed.data.dueAt);
    if (!Number.isNaN(d.getTime())) existing.dueAt = d;
  }

  if (parsed.data.sectionId && Types.ObjectId.isValid(parsed.data.sectionId)) {
    const TaskSection = getTaskSectionModel(conn);
    const sec = await TaskSection.findOne({
      _id: parsed.data.sectionId,
      tenantId: guard.user.tenantId,
      isActive: true,
    }).lean();
    if (sec) {
      existing.sectionId = sec._id;
      existing.sectionName = sec.name;
    }
  }

  if (parsed.data.assigneeId && parsed.data.assigneeId !== String(existing.assigneeId ?? "")) {
    const targetAssignee = ctx.eligibleAssignees.find((a) => a.id === parsed.data.assigneeId);
    if (!targetAssignee) {
      return NextResponse.json(
        { error: "Hierarchy violation: assignee must be a lower-level role in your scope" },
        { status: 403 }
      );
    }
    existing.assigneeId = new Types.ObjectId(targetAssignee.id);
    existing.assigneeName = targetAssignee.name;
    existing.assigneeEmail = targetAssignee.email;
    existing.assigneeRoleTitle = targetAssignee.roleTitle;
    existing.assigneeHierarchyLevel = targetAssignee.hierarchyLevel;
    existing.department = targetAssignee.department;
    existing.organizationName = targetAssignee.orgUnitName;
  }

  await existing.save();

  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "delete",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Task id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);
  const existing = await Task.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (!existing) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  const isCreator =
    (existing.assignedById && String(existing.assignedById) === guard.user.id) ||
    (existing.createdBy && String(existing.createdBy) === guard.user.id);

  if (!isCreator && actorLevel > 2) {
    return NextResponse.json(
      { error: "Forbidden: only the task creator or executive (L0–L2) can delete this task" },
      { status: 403 }
    );
  }

  await Task.deleteOne({ _id: existing._id });
  return NextResponse.json({ ok: true });
}
