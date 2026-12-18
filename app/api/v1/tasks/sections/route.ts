import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { getTaskModel, getTaskSectionModel } from "@/models/Task";
import { getOrgUnitModel } from "@/models/OrgUnit";
import { guardApiRoute } from "@/lib/auth/policy";
import { getTaskHierarchyContext } from "@/lib/tasks/hierarchy";

const CreateSectionSchema = z.object({
  name: z.string().min(2, "Project section name must be at least 2 characters").max(100),
  description: z.string().max(400).optional(),
  organizationName: z.string().optional(),
  department: z.string().optional(),
  orgUnitId: z.string().optional().nullable(),
});

const PatchSectionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(2).max(80).optional(),
  description: z.string().max(300).optional(),
  department: z.string().optional(),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "list",
  });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const TaskSection = getTaskSectionModel(conn);
  const Task = getTaskModel(conn);
  const ctx = await getTaskHierarchyContext(conn, guard.user);

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  const baseFilter: Record<string, unknown> = {
    tenantId: guard.user.tenantId,
    isActive: true,
  };

  if (actorLevel > 2) {
    const visibleIds = Array.from(ctx.visibleUserIds).map((id) => new Types.ObjectId(id));
    const taskSectionIds = await Task.distinct("sectionId", {
      tenantId: guard.user.tenantId,
      sectionId: { $ne: null },
      $or: [
        { assigneeId: { $in: visibleIds } },
        { assignedById: { $in: visibleIds } },
      ],
    });

    const orClauses: Record<string, unknown>[] = [
      { ownerId: { $in: visibleIds } },
      { _id: { $in: taskSectionIds } },
    ];
    if (guard.user.orgUnitId) {
      orClauses.push({ orgUnitId: new Types.ObjectId(guard.user.orgUnitId) });
    }
    if (guard.user.department) {
      orClauses.push({ department: guard.user.department });
    }
    baseFilter.$or = orClauses;
  }

  const sections = await TaskSection.find(baseFilter)
    .sort({ createdAt: -1 })
    .lean();

  // Aggregate task counts per section
  const countFilter: Record<string, unknown> = {
    tenantId: new Types.ObjectId(guard.user.tenantId),
    sectionId: { $in: sections.map((s) => s._id) },
  };
  if (actorLevel > 2) {
    const visibleIds = Array.from(ctx.visibleUserIds).map((id) => new Types.ObjectId(id));
    countFilter.$or = [
      { assigneeId: { $in: visibleIds } },
      { assignedById: { $in: visibleIds } },
      { createdBy: { $in: visibleIds } },
    ];
  }

  const counts = await Task.aggregate<{
    _id: Types.ObjectId;
    total: number;
    pending: number;
    completed: number;
  }>([
    { $match: countFilter },
    {
      $group: {
        _id: "$sectionId",
        total: { $sum: 1 },
        pending: {
          $sum: {
            $cond: [{ $in: ["$status", ["PENDING", "IN_PROGRESS"]] }, 1, 0],
          },
        },
        completed: {
          $sum: {
            $cond: [{ $eq: ["$status", "COMPLETED"] }, 1, 0],
          },
        },
      },
    },
  ]);

  const countMap = new Map(
    counts.map((c) => [
      String(c._id),
      { total: c.total, pending: c.pending, completed: c.completed },
    ])
  );

  const enriched = sections.map((s) => ({
    ...s,
    taskCount: countMap.get(String(s._id))?.total ?? 0,
    openCount: countMap.get(String(s._id))?.pending ?? 0,
    completedCount: countMap.get(String(s._id))?.completed ?? 0,
  }));

  return NextResponse.json({ data: enriched });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, {
    resourceType: "Task",
    action: "create",
  });
  if (!guard.ok) return guard.response;

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  if (actorLevel > 6) {
    return NextResponse.json(
      { error: "Staff (L7) cannot create task sections. Only L2–L6 roles can create sections." },
      { status: 403 }
    );
  }

  const body = await req.json();
  const parsed = CreateSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid section payload" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const TaskSection = getTaskSectionModel(conn);
  const OrgUnit = getOrgUnitModel(conn);

  let orgUnitId: Types.ObjectId | null = null;
  let organizationName = parsed.data.organizationName?.trim() || guard.user.orgUnitName || "";
  let departmentName = parsed.data.department?.trim() || guard.user.department || "OPERATIONS";
  if (parsed.data.orgUnitId && Types.ObjectId.isValid(parsed.data.orgUnitId)) {
    const unit = await OrgUnit.findOne({
      _id: parsed.data.orgUnitId,
      tenantId: guard.user.tenantId,
    }).lean();
    if (unit) {
      orgUnitId = unit._id;
      organizationName = unit.organizationName || organizationName;
      departmentName = parsed.data.department?.trim() || unit.name || departmentName;
    }
  } else if (guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)) {
    orgUnitId = new Types.ObjectId(guard.user.orgUnitId);
  }

  const created = await TaskSection.create({
    tenantId: guard.user.tenantId,
    name: parsed.data.name.trim(),
    description: parsed.data.description?.trim() ?? "",
    department: departmentName,
    orgUnitId,
    organizationName,
    ownerId: guard.user.id,
    ownerName: guard.user.name,
    ownerHierarchyLevel: actorLevel,
    isActive: true,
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
  const parsed = PatchSectionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid section update" },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const TaskSection = getTaskSectionModel(conn);
  const existing = await TaskSection.findOne({
    _id: parsed.data.id,
    tenantId: guard.user.tenantId,
  });

  if (!existing) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  const isOwner = String(existing.ownerId) === guard.user.id;
  if (!isOwner && actorLevel > 2 && actorLevel >= existing.ownerHierarchyLevel) {
    return NextResponse.json(
      { error: "Forbidden: only the section creator or a higher role can edit this section" },
      { status: 403 }
    );
  }

  if (parsed.data.name !== undefined) existing.name = parsed.data.name.trim();
  if (parsed.data.description !== undefined) existing.description = parsed.data.description.trim();
  if (parsed.data.department !== undefined) existing.department = parsed.data.department.trim();
  await existing.save();

  if (parsed.data.name !== undefined) {
    const Task = getTaskModel(conn);
    await Task.updateMany(
      { tenantId: guard.user.tenantId, sectionId: existing._id },
      { $set: { sectionName: existing.name } }
    );
  }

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
    return NextResponse.json({ error: "Section id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const TaskSection = getTaskSectionModel(conn);
  const existing = await TaskSection.findOne({
    _id: id,
    tenantId: guard.user.tenantId,
  });

  if (!existing) {
    return NextResponse.json({ error: "Section not found" }, { status: 404 });
  }

  const actorLevel = guard.user.hierarchyLevel ?? 7;
  const isOwner = String(existing.ownerId) === guard.user.id;
  if (!isOwner && actorLevel > 2) {
    return NextResponse.json(
      { error: "Forbidden: only the section creator or executive (L0–L2) can delete this section" },
      { status: 403 }
    );
  }

  existing.isActive = false;
  await existing.save();

  return NextResponse.json({ ok: true });
}
