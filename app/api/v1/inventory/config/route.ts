import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getInventoryFormConfigModel,
  getInventoryTypeModel,
  getProductTypeModel,
} from "@/models/InventorySuite";
import { getUserModel } from "@/models/User";
import { collectSubordinateIds } from "@/lib/hrms/scope";
import { resolvePipelineScope } from "@/lib/crm/pipeline-scope";
import { guardApiRoute } from "@/lib/auth/policy";
import { requireMaxLevel } from "@/lib/inventory/scope";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind") || "product_type";
  const search = (searchParams.get("search") ?? "").trim();

  const conn = await getCoreConnection();
  const tenantObjId = new Types.ObjectId(guard.user.tenantId);

  if (kind === "inventory_type") {
    const Model = getInventoryTypeModel(conn);
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 50)));
    const filter: Record<string, unknown> = { tenantId: tenantObjId };
    if (search) {
      filter.$or = [
        { inventoryTypeName: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }
    const [rows, total] = await Promise.all([
      Model.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Model.countDocuments(filter),
    ]);
    return NextResponse.json({ data: rows, meta: { total }, isSuperAdmin: guard.user.hierarchyLevel === 0 || guard.user.tier === "SUPERADMIN" });
  }

  if (kind === "active_form") {
    const Model = getInventoryFormConfigModel(conn);
    const paramDeptHeadId = searchParams.get("departmentHeadId");
    const scope = await resolvePipelineScope(conn, guard.user);
    const effectiveHeadId =
      paramDeptHeadId && Types.ObjectId.isValid(paramDeptHeadId)
        ? paramDeptHeadId
        : scope.departmentHeadId;

    let forms: unknown[] = [];
    if (effectiveHeadId && Types.ObjectId.isValid(effectiveHeadId)) {
      forms = await Model.find({
        tenantId: tenantObjId,
        departmentHeadId: new Types.ObjectId(effectiveHeadId),
      })
        .sort({ updatedAt: -1 })
        .lean();
    }
    if (forms.length === 0 && !paramDeptHeadId) {
      forms = await Model.find({ tenantId: tenantObjId, departmentHeadId: null })
        .sort({ updatedAt: -1 })
        .lean();
    }
    return NextResponse.json({ data: forms, effectiveDepartmentHeadId: effectiveHeadId ?? null });
  }

  if (kind === "form_config") {
    const Model = getInventoryFormConfigModel(conn);
    const User = getUserModel(conn);
    const InvType = getInventoryTypeModel(conn);
    const filter: Record<string, unknown> = { tenantId: tenantObjId };
    if (search) {
      filter.$or = [
        { inventoryTypeName: { $regex: search, $options: "i" } },
        { departmentHeadName: { $regex: search, $options: "i" } },
        { directorName: { $regex: search, $options: "i" } },
        { department: { $regex: search, $options: "i" } },
      ];
    }
    const [rows, allHierarchyUsers, invTypes] = await Promise.all([
      Model.find(filter).sort({ updatedAt: -1 }).lean(),
      User.find({ tenantId: tenantObjId, hierarchyLevel: { $lte: 4 }, isActive: true })
        .select("_id name email tier hierarchyLevel department orgUnitId orgUnitName managerId")
        .sort({ name: 1 })
        .lean(),
      InvType.find({ tenantId: tenantObjId }).select("_id inventoryTypeName").sort({ inventoryTypeName: 1 }).lean(),
    ]);

    const directors = allHierarchyUsers.filter((u) => u.hierarchyLevel === 1);
    const deptHeads = allHierarchyUsers.filter((u) => u.hierarchyLevel === 4);

    // Map each L4 Dept Head to their ancestor Director (L1)
    const directorSubMap = new Map<string, Set<string>>();
    for (const dir of directors) {
      directorSubMap.set(String(dir._id), collectSubordinateIds(String(dir._id), allHierarchyUsers as never[]));
    }

    return NextResponse.json({
      data: rows,
      directors: directors.map((d) => ({
        id: String(d._id),
        name: d.name,
        email: d.email,
      })),
      departmentHeads: deptHeads.map((u) => {
        let dirId = "";
        for (const [dId, subs] of directorSubMap.entries()) {
          if (subs.has(String(u._id))) {
            dirId = dId;
            break;
          }
        }
        return {
          id: String(u._id),
          name: u.name,
          email: u.email,
          department: u.department,
          orgUnitId: u.orgUnitId ? String(u.orgUnitId) : "",
          orgUnitName: u.orgUnitName ?? "",
          directorId: dirId,
        };
      }),
      inventoryTypes: invTypes.map((t) => t.inventoryTypeName),
      isSuperAdmin: guard.user.hierarchyLevel === 0 || guard.user.tier === "SUPERADMIN",
    });
  }

  const Model = getProductTypeModel(conn);
  const filter: Record<string, unknown> = { tenantId: tenantObjId };
  if (search) filter.displayName = { $regex: search, $options: "i" };
  const rows = await Model.find(filter).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data: rows });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const kind = String(body?.kind || "product_type");
  const conn = await getCoreConnection();
  const tenantObjId = new Types.ObjectId(guard.user.tenantId);

  if (kind === "inventory_type") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    const name = String(body.inventoryTypeName ?? "").trim();
    if (!name) return NextResponse.json({ error: "Inventory type name is required" }, { status: 400 });
    const Model = getInventoryTypeModel(conn);
    const created = await Model.create({
      tenantId: tenantObjId,
      inventoryTypeName: name,
      description: String(body.description ?? "").trim(),
      createdById: guard.user.id,
    });
    return NextResponse.json({ data: created }, { status: 201 });
  }

  if (kind === "form_config") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    const invType = String(body.inventoryTypeName ?? "").trim();
    if (!invType) return NextResponse.json({ error: "Inventory type name is required" }, { status: 400 });

    const dirIdRaw = String(body.directorId ?? "").trim();
    let directorId: Types.ObjectId | null = null;
    let directorName = "";
    if (dirIdRaw && Types.ObjectId.isValid(dirIdRaw)) {
      const dir = await getUserModel(conn)
        .findOne({ _id: dirIdRaw, tenantId: tenantObjId })
        .select("_id name")
        .lean();
      if (dir) {
        directorId = dir._id;
        directorName = dir.name;
      }
    }

    const deptHeadIdRaw = String(body.departmentHeadId ?? "").trim();
    let departmentHeadId: Types.ObjectId | null = null;
    let departmentHeadName = "All / Default";
    let department = "";
    let orgUnitId: Types.ObjectId | null = null;
    let orgUnitName = "";

    if (deptHeadIdRaw && Types.ObjectId.isValid(deptHeadIdRaw)) {
      const head = await getUserModel(conn)
        .findOne({ _id: deptHeadIdRaw, tenantId: tenantObjId, hierarchyLevel: 4 })
        .select("_id name department orgUnitId orgUnitName")
        .lean();
      if (!head) {
        return NextResponse.json({ error: "Selected Department Head (L4) not found" }, { status: 404 });
      }
      departmentHeadId = head._id;
      departmentHeadName = head.name;
      department = head.department;
      orgUnitId = head.orgUnitId ?? null;
      orgUnitName = head.orgUnitName ?? "";
    }

    const Model = getInventoryFormConfigModel(conn);
    const updated = await Model.findOneAndUpdate(
      { tenantId: tenantObjId, departmentHeadId, inventoryTypeName: invType },
      {
        $set: {
          directorId,
          directorName,
          departmentHeadId,
          departmentHeadName,
          department,
          orgUnitId,
          orgUnitName,
          standardFields: Array.isArray(body.standardFields) ? body.standardFields : [],
          customFields: Array.isArray(body.customFields) ? body.customFields : [],
          createdById: guard.user.id,
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    return NextResponse.json({ data: updated }, { status: 201 });
  }

  // product_type: L0-L5
  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;
  const displayName = String(body.displayName ?? "").trim();
  if (!displayName) return NextResponse.json({ error: "Product type name is required" }, { status: 400 });
  const baseSlug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "type";
  const Model = getProductTypeModel(conn);
  let slug = baseSlug;
  let suffix = 1;
  while (await Model.exists({ tenantId: tenantObjId, slug })) {
    slug = `${baseSlug}-${suffix++}`;
  }
  const created = await Model.create({
    tenantId: tenantObjId,
    displayName,
    slug,
    description: String(body.description ?? "").trim(),
    createdById: guard.user.id,
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const kind = String(body?.kind || "product_type");
  const id = String(body?.id || "");
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid id is required" }, { status: 400 });
  }
  const conn = await getCoreConnection();

  if (kind === "inventory_type") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    const Model = getInventoryTypeModel(conn);
    const updated = await Model.findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      {
        $set: {
          ...(body.inventoryTypeName ? { inventoryTypeName: String(body.inventoryTypeName).trim() } : {}),
          ...(body.description !== undefined ? { description: String(body.description).trim() } : {}),
        },
      },
      { returnDocument: "after" }
    );
    return NextResponse.json({ data: updated });
  }

  if (kind === "form_config") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    const updated = await getInventoryFormConfigModel(conn).findOneAndUpdate(
      { _id: id, tenantId: guard.user.tenantId },
      {
        $set: {
          ...(Array.isArray(body.standardFields) ? { standardFields: body.standardFields } : {}),
          ...(Array.isArray(body.customFields) ? { customFields: body.customFields } : {}),
        },
      },
      { returnDocument: "after" }
    );
    return NextResponse.json({ data: updated });
  }

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;
  const Model = getProductTypeModel(conn);
  const updated = await Model.findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    {
      $set: {
        ...(body.displayName ? { displayName: String(body.displayName).trim() } : {}),
        ...(body.description !== undefined ? { description: String(body.description).trim() } : {}),
      },
    },
    { returnDocument: "after" }
  );
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const kind = searchParams.get("kind") || "product_type";
  const id = searchParams.get("id") || "";
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid id is required" }, { status: 400 });
  }
  const conn = await getCoreConnection();

  if (kind === "inventory_type") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    await getInventoryTypeModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  }

  if (kind === "form_config") {
    const denied = requireMaxLevel(guard.user, 0);
    if (denied) return denied;
    await getInventoryFormConfigModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  }

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;
  await getProductTypeModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
