import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTaskModel } from "@/models/Task";
import { guardApiRoute } from "@/lib/auth/policy";

const CreateTaskSchema = z.object({
  title: z.string().min(2),
  description: z.string().optional(),
  department: z.string().default("OPERATIONS"),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]).default("MEDIUM"),
  assigneeName: z.string().min(2),
  dueHours: z.number().int().min(1).default(24),
  requireImage: z.boolean().default(false),
});

const PatchTaskSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "OVERDUE", "CANCELLED"]),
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

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);

  const filter: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (search) {
    filter.$or = [
      { title: { $regex: search, $options: "i" } },
      { assigneeName: { $regex: search, $options: "i" } },
      { department: { $regex: search, $options: "i" } },
    ];
  }

  const [rows, total] = await Promise.all([
    Task.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Task.countDocuments(filter),
  ]);

  return NextResponse.json({ data: rows, meta: { total } });
}

export async function POST(req: NextRequest) {
  const body = await req.json();
  const parsed = CreateTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid task payload" },
      { status: 400 }
    );
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);

  const created = await Task.create({
    tenantId: guard.user.tenantId,
    title: parsed.data.title.trim(),
    description: parsed.data.description ?? "",
    department: parsed.data.department,
    priority: parsed.data.priority,
    status: "PENDING",
    assigneeName: parsed.data.assigneeName.trim(),
    dueAt: new Date(Date.now() + parsed.data.dueHours * 3600 * 1000),
    proofConfig: {
      requireImage: parsed.data.requireImage,
      requireAudio: false,
      requireVideo: false,
    },
    createdBy: guard.user.id,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const body = await req.json();
  const parsed = PatchTaskSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid status" }, { status: 400 });
  }

  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "update",
    resourceId: parsed.data.id,
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Task = getTaskModel(conn);

  const updated = await Task.findOneAndUpdate(
    { _id: parsed.data.id, tenantId: guard.user.tenantId },
    { $set: { status: parsed.data.status } },
    { returnDocument: "after" }
  );

  if (!updated) {
    return NextResponse.json({ error: "Task not found" }, { status: 404 });
  }

  return NextResponse.json({ data: updated });
}
