import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getInventoryFormConfigModel,
  getInventoryProductModel,
  getStockMovementModel,
} from "@/models/InventorySuite";
import { getUserModel } from "@/models/User";
import { collectSubordinateIds } from "@/lib/hrms/scope";
import { resolvePipelineScope } from "@/lib/crm/pipeline-scope";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

function generate6DigitBarcode(): string {
  const hex = randomUUID().replace(/-/g, "");
  return BigInt(`0x${hex}`).toString().padStart(6, "0").slice(0, 6);
}

const CreateProductSchema = z.object({
  uniqueId: z.string().min(2, "Unique SKU/ID is required").max(60),
  productName: z.string().min(2, "Product name is required").max(160),
  productType: z.string().default("General"),
  inventoryType: z.string().default("Standard"),
  departmentHeadId: z.string().optional().nullable(),
  quantity: z.number().int().min(0).default(0),
  costPrice: z.number().min(0).default(0),
  sellingPrice: z.number().min(0).default(0),
  gstPercent: z.number().min(0).max(100).default(18),
  customValues: z.record(z.string(), z.unknown()).optional().default({}),
});

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const movementsForId = searchParams.get("movementsForId");
  const conn = await getCoreConnection();

  if (movementsForId && Types.ObjectId.isValid(movementsForId)) {
    const StockMovement = getStockMovementModel(conn);
    const movements = await StockMovement.find({
      tenantId: guard.user.tenantId,
      inventoryItemId: movementsForId,
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .lean();
    return NextResponse.json({ data: movements });
  }

  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const productType = (searchParams.get("productType") ?? "ALL").trim();
  const inventoryType = (searchParams.get("inventoryType") ?? "ALL").trim();
  const targetUserId = (searchParams.get("targetUserId") ?? "ALL").trim();

  const scope = await resolveInventoryScope(conn, guard.user);
  const filter = buildInventoryScopeFilter(scope);
  const actorLevel = guard.user.hierarchyLevel ?? 7;

  const allHierarchyUsers = (await getUserModel(conn)
    .find({ tenantId: guard.user.tenantId, isActive: true, hierarchyLevel: { $gte: 2, $lte: 7 } })
    .select("_id name email roleTitle tier hierarchyLevel department orgUnitId orgUnitName managerId")
    .sort({ hierarchyLevel: 1, name: 1 })
    .lean()) as Array<{
    _id: unknown;
    name: string;
    email: string;
    roleTitle: string;
    tier: string;
    hierarchyLevel: number;
    department: string;
    orgUnitId?: unknown;
    orgUnitName?: string;
    managerId?: unknown;
  }>;

  if (targetUserId && targetUserId !== "ALL" && Types.ObjectId.isValid(targetUserId)) {
    const subs = collectSubordinateIds(targetUserId, allHierarchyUsers);
    const treeObjIds = [targetUserId, ...subs]
      .filter((id) => Types.ObjectId.isValid(id))
      .map((id) => new Types.ObjectId(id));
    filter.$or = [
      { createdById: { $in: treeObjIds } },
      { departmentHeadId: { $in: treeObjIds } },
    ];
  }

  if (inventoryType && inventoryType !== "ALL") filter.inventoryType = inventoryType;
  if (productType && productType !== "ALL") filter.productType = productType;
  if (search) {
    const searchClauses = [
      { productName: { $regex: search, $options: "i" } },
      { uniqueId: { $regex: search, $options: "i" } },
      { barcodeNumber: { $regex: search, $options: "i" } },
      { productType: { $regex: search, $options: "i" } },
      { inventoryType: { $regex: search, $options: "i" } },
    ];
    if (filter.$or) {
      filter.$and = [{ $or: filter.$or }, { $or: searchClauses }];
      delete filter.$or;
    } else {
      filter.$or = searchClauses;
    }
  }

  const Product = getInventoryProductModel(conn);
  const FormConfig = getInventoryFormConfigModel(conn);
  const [rows, total, lowStockCount, distinctInvTypes, formInvTypes] = await Promise.all([
    Product.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
    Product.countDocuments({ ...buildInventoryScopeFilter(scope), quantity: { $lte: 5 } }),
    Product.distinct("inventoryType", buildInventoryScopeFilter(scope)),
    FormConfig.find({ tenantId: guard.user.tenantId })
      .select("inventoryTypeName departmentHeadId standardFields customFields")
      .lean(),
  ]);

  const deptHeads = allHierarchyUsers
    .filter((u) => u.hierarchyLevel === 4)
    .map((u) => ({
      id: String(u._id),
      name: u.name,
      department: u.department,
      orgUnitName: u.orgUnitName ?? "",
    }));

  const actorSubs = actorLevel <= 2 ? null : collectSubordinateIds(guard.user.id, allHierarchyUsers);
  const hierarchyUsers =
    actorLevel < 7
      ? allHierarchyUsers
          .filter((u) => {
            if (u.hierarchyLevel <= actorLevel) return false;
            if (actorLevel <= 2) return true;
            return (
              actorSubs?.has(String(u._id)) ||
              (guard.user.department && u.department === guard.user.department)
            );
          })
          .map((u) => ({
            id: String(u._id),
            name: u.name,
            roleTitle: u.roleTitle,
            hierarchyLevel: u.hierarchyLevel,
            department: u.department,
            orgUnitId: u.orgUnitId ? String(u.orgUnitId) : "",
            managerId: u.managerId ? String(u.managerId) : "",
          }))
      : [];

  // Resolve matching form columns when a specific inventoryType is selected
  let formColumns: {
    inventoryTypeName: string;
    standardFields: Array<{ fieldKey: string; label: string; type?: string }>;
    customFields: Array<{ key: string; label: string; type: string }>;
  } | null = null;

  if (inventoryType && inventoryType !== "ALL") {
    const matchedForm =
      formInvTypes.find(
        (f) =>
          f.inventoryTypeName === inventoryType &&
          (targetUserId === "ALL" || !f.departmentHeadId || String(f.departmentHeadId) === targetUserId)
      ) ?? formInvTypes.find((f) => f.inventoryTypeName === inventoryType);

    if (matchedForm) {
      formColumns = {
        inventoryTypeName: matchedForm.inventoryTypeName,
        standardFields: matchedForm.standardFields ?? [],
        customFields: matchedForm.customFields ?? [],
      };
    }
  }

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats: { totalProducts: total, lowStockCount },
    actorLevel,
    departmentHeads: deptHeads,
    hierarchyUsers,
    formColumns,
    inventoryTypes: Array.from(
      new Set([
        ...distinctInvTypes.filter(Boolean),
        ...formInvTypes.map((f) => f.inventoryTypeName).filter(Boolean),
      ])
    ).sort(),
    formInventoryMap: formInvTypes.map((f) => ({
      inventoryTypeName: f.inventoryTypeName,
      departmentHeadId: f.departmentHeadId ? String(f.departmentHeadId) : "",
    })),
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 7);
  if (denied) return denied;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Product = getInventoryProductModel(conn);
  const StockMovement = getStockMovementModel(conn);

  // Bulk import with uniqueId deduplication
  if (body?.kind === "bulk_import" && Array.isArray(body.rows)) {
    let createdCount = 0;
    let updatedCount = 0;
    for (const r of body.rows as Array<Record<string, unknown>>) {
      const uid = String(r.uniqueId ?? "").trim().toUpperCase();
      const name = String(r.productName ?? "").trim();
      const qty = Math.max(0, Number(r.quantity ?? 0));
      if (!uid || !name) continue;

      const existing = await Product.findOne({ tenantId: guard.user.tenantId, uniqueId: uid });
      if (existing) {
        const prev = existing.quantity;
        existing.quantity = prev + qty;
        await existing.save();
        if (qty > 0) {
          await StockMovement.create({
            tenantId: guard.user.tenantId,
            orgUnitId: existing.orgUnitId ?? null,
            inventoryItemId: existing._id,
            productName: existing.productName,
            type: "In",
            sourceType: "MANUAL_ADD",
            quantity: qty,
            previousQuantity: prev,
            newQuantity: existing.quantity,
            reason: "Bulk CSV Import",
            performedById: guard.user.id,
            performedByName: guard.user.name,
          });
        }
        updatedCount += 1;
      } else {
        const created = await Product.create({
          tenantId: guard.user.tenantId,
          orgUnitId: guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
            ? new Types.ObjectId(guard.user.orgUnitId)
            : null,
          department: guard.user.department || "OPERATIONS",
          createdById: guard.user.id,
          uniqueId: uid,
          barcodeNumber: generate6DigitBarcode(),
          productName: name,
          productType: String(r.productType ?? "General").trim(),
          costPrice: Math.max(0, Number(r.costPrice ?? 0)),
          sellingPrice: Math.max(0, Number(r.sellingPrice ?? 0)),
          gstPercent: Math.max(0, Number(r.gstPercent ?? 18)),
          quantity: qty,
        });
        await StockMovement.create({
          tenantId: guard.user.tenantId,
          orgUnitId: created.orgUnitId ?? null,
          inventoryItemId: created._id,
          productName: created.productName,
          type: "In",
          sourceType: "INITIAL_STOCK",
          quantity: qty,
          previousQuantity: 0,
          newQuantity: qty,
          reason: "Bulk CSV Import",
          performedById: guard.user.id,
          performedByName: guard.user.name,
        });
        createdCount += 1;
      }
    }
    return NextResponse.json({ ok: true, createdCount, updatedCount }, { status: 201 });
  }

  const parsed = CreateProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid product payload" },
      { status: 400 }
    );
  }

  const uid = parsed.data.uniqueId.trim().toUpperCase();
  if (await Product.exists({ tenantId: guard.user.tenantId, uniqueId: uid })) {
    return NextResponse.json({ error: `Product with Unique ID ${uid} already exists` }, { status: 409 });
  }

  const scope = await resolvePipelineScope(conn, guard.user);
  let departmentHeadId: Types.ObjectId | null =
    scope.departmentHeadId && Types.ObjectId.isValid(scope.departmentHeadId)
      ? new Types.ObjectId(scope.departmentHeadId)
      : null;
  let orgUnitId: Types.ObjectId | null =
    guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null;
  let department = guard.user.department || "OPERATIONS";

  if (parsed.data.departmentHeadId && Types.ObjectId.isValid(parsed.data.departmentHeadId)) {
    const head = await getUserModel(conn)
      .findOne({ _id: parsed.data.departmentHeadId, tenantId: guard.user.tenantId })
      .select("_id orgUnitId department")
      .lean();
    if (head) {
      departmentHeadId = head._id;
      orgUnitId = head.orgUnitId ?? orgUnitId;
      department = head.department || department;
    }
  }

  const created = await Product.create({
    tenantId: guard.user.tenantId,
    departmentHeadId,
    orgUnitId,
    department,
    createdById: guard.user.id,
    uniqueId: uid,
    barcodeNumber: generate6DigitBarcode(),
    productName: parsed.data.productName.trim(),
    productType: parsed.data.productType.trim(),
    inventoryType: parsed.data.inventoryType.trim(),
    quantity: parsed.data.quantity,
    costPrice: parsed.data.costPrice,
    sellingPrice: parsed.data.sellingPrice,
    gstPercent: parsed.data.gstPercent,
    customValues: parsed.data.customValues ?? {},
  });

  await StockMovement.create({
    tenantId: guard.user.tenantId,
    orgUnitId: created.orgUnitId ?? null,
    inventoryItemId: created._id,
    productName: created.productName,
    type: "In",
    sourceType: "INITIAL_STOCK",
    quantity: created.quantity,
    previousQuantity: 0,
    newQuantity: created.quantity,
    reason: "Initial inventory entry",
    performedById: guard.user.id,
    performedByName: guard.user.name,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 6);
  if (denied) return denied;

  const body = await req.json();
  const id = String(body?.id ?? "");
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid product id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Product = getInventoryProductModel(conn);
  const StockMovement = getStockMovementModel(conn);

  const existing = await Product.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) {
    return NextResponse.json({ error: "Product not found" }, { status: 404 });
  }

  if (body.addQuantity !== undefined && Number(body.addQuantity) !== 0) {
    const delta = Number(body.addQuantity);
    const prev = existing.quantity;
    const nextQty = Math.max(0, prev + delta);
    existing.quantity = nextQty;
    await StockMovement.create({
      tenantId: guard.user.tenantId,
      orgUnitId: existing.orgUnitId ?? null,
      inventoryItemId: existing._id,
      productName: existing.productName,
      type: delta >= 0 ? "In" : "Out",
      sourceType: delta >= 0 ? "MANUAL_ADD" : "MANUAL_ADJUSTMENT",
      quantity: Math.abs(delta),
      previousQuantity: prev,
      newQuantity: nextQty,
      reason: String(body.reason || "Manual stock update"),
      performedById: guard.user.id,
      performedByName: guard.user.name,
    });
  }

  if (body.productName) existing.productName = String(body.productName).trim();
  if (body.productType) existing.productType = String(body.productType).trim();
  if (body.costPrice !== undefined) existing.costPrice = Math.max(0, Number(body.costPrice));
  if (body.sellingPrice !== undefined) existing.sellingPrice = Math.max(0, Number(body.sellingPrice));
  if (body.gstPercent !== undefined) existing.gstPercent = Math.max(0, Number(body.gstPercent));

  await existing.save();
  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid product id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  await getInventoryProductModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
