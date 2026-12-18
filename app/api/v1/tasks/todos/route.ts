import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTodoItemModel } from "@/models/Task";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateTodoSchema = z.object({
  title: z.string().min(1, "To-do title is required").max(200),
  notes: z.string().max(1000).optional(),
  category: z.string().max(50).default("General"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  dueAt: z.string().optional().nullable(),
});

const PatchTodoSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(200).optional(),
  notes: z.string().max(1000).optional(),
  category: z.string().max(50).optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).optional(),
  status: z.enum(["TODO", "IN_PROGRESS", "DONE"]).optional(),
  dueAt: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 15)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "").trim();
  const priority = (searchParams.get("priority") ?? "").trim();

  const conn = await getCoreConnection();
  const TodoItem = getTodoItemModel(conn);

  const baseFilter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
    userId: new Types.ObjectId(guard.user.id),
  };

  const filter: Record<string, unknown> = { ...baseFilter };
  if (status && status !== "ALL") {
    filter.status = status;
  }
  if (priority && priority !== "ALL") {
    filter.priority = priority;
  }
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { notes: { $regex: search, $options: "i" } },
      { category: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total, statsAgg] = await Promise.all([
    TodoItem.find(filter)
      .sort({ status: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    TodoItem.countDocuments(filter),
    TodoItem.aggregate<{ _id: string; count: number }>([
      { $match: baseFilter },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const statusMap = new Map(statsAgg.map((s) => [s._id, s.count]));
  const stats = {
    total: Array.from(statusMap.values()).reduce((a, b) => a + b, 0),
    todo: statusMap.get("TODO") ?? 0,
    inProgress: statusMap.get("IN_PROGRESS") ?? 0,
    done: statusMap.get("DONE") ?? 0,
  };

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats,
    roleContext: {
      name: guard.user.name,
      roleCode: guard.user.roleCode,
      roleTitle: guard.user.roleTitle,
      hierarchyLevel: guard.user.hierarchyLevel,
      department: guard.user.department,
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = CreateTodoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid to-do payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const TodoItem = getTodoItemModel(conn);

  let dueAt: Date | null = null;
  if (parsed.data.dueAt) {
    const d = new Date(parsed.data.dueAt);
    if (!Number.isNaN(d.getTime())) dueAt = d;
  }

  const created = await TodoItem.create({
    tenantId: guard.user.tenantId,
    userId: guard.user.id,
    userName: guard.user.name,
    roleCode: guard.user.roleCode,
    roleTitle: guard.user.roleTitle,
    hierarchyLevel: guard.user.hierarchyLevel ?? 7,
    department: guard.user.department,
    title: parsed.data.title.trim(),
    notes: parsed.data.notes?.trim() ?? "",
    category: parsed.data.category?.trim() || "General",
    priority: parsed.data.priority,
    status: "TODO",
    dueAt,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "update",
  });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = PatchTodoSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid to-do update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const TodoItem = getTodoItemModel(conn);

  const existing = await TodoItem.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
    userId: guard.user.id,
  });

  if (!existing) {
    return NextResponse.json({ error: "To-do item not found" }, { status: 404 });
  }

  if (parsed.data.title !== undefined) existing.title = parsed.data.title.trim();
  if (parsed.data.notes !== undefined) existing.notes = parsed.data.notes.trim();
  if (parsed.data.category !== undefined) existing.category = parsed.data.category.trim();
  if (parsed.data.priority !== undefined) existing.priority = parsed.data.priority;
  if (parsed.data.status !== undefined) {
    existing.status = parsed.data.status;
    existing.completedAt = parsed.data.status === "DONE" ? new Date() : null;
  }
  if (parsed.data.dueAt !== undefined) {
    if (!parsed.data.dueAt) {
      existing.dueAt = null;
    } else {
      const d = new Date(parsed.data.dueAt);
      if (!Number.isNaN(d.getTime())) existing.dueAt = d;
    }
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
    return NextResponse.json({ error: "To-do id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const TodoItem = getTodoItemModel(conn);
  const result = await TodoItem.deleteOne({
    _id: id,
    tenantId: guard.user.tenantId,
    userId: guard.user.id,
  });

  if (result.deletedCount === 0) {
    return NextResponse.json({ error: "To-do item not found" }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
