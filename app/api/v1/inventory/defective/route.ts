import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getBranchExpenseModel,
  getDefectiveProductModel,
  getInventoryProductModel,
  getStockMovementModel,
} from "@/models/InventorySuite";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  enforceMakerChecker,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const status = (searchParams.get("status") ?? "ALL").trim();

  const conn = await getCoreConnection();
  const scope = await resolveInventoryScope(conn, guard.user);
  const filter = buildInventoryScopeFilter(scope);
  if (status && status !== "ALL") filter.status = status;
  if (search) {
    filter.$or = [
      { productName: { $regex: search, $options: "i" } },
      { symptom: { $regex: search, $options: "i" } },
      { sourceReference: { $regex: search, $options: "i" } },
    ];
  }

  const Defective = getDefectiveProductModel(conn);
  const [rows, total, products] = await Promise.all([
    Defective.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Defective.countDocuments(filter),
    getInventoryProductModel(conn)
      .find(buildInventoryScopeFilter(scope))
      .select("_id productName uniqueId quantity")
      .sort({ productName: 1 })
      .lean(),
  ]);

  return NextResponse.json({
    data: rows,
    meta: { total },
    products,
    actorLevel: guard.user.hierarchyLevel ?? 7,
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const productName = String(body?.productName ?? "").trim();
  const quantity = Math.max(1, Number(body?.quantity ?? 1));
  const source = (body?.source || "In-Store Damage") as
    | "Customer Return"
    | "In-Store Damage"
    | "Vendor Return"
    | "Other";

  if (!productName) {
    return NextResponse.json({ error: "Product name is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Product = getInventoryProductModel(conn);
  const Defective = getDefectiveProductModel(conn);
  const StockMovement = getStockMovementModel(conn);

  let inventoryId: Types.ObjectId | null = null;
  if (body.inventoryId && Types.ObjectId.isValid(body.inventoryId)) {
    const prod = await Product.findOne({ _id: body.inventoryId, tenantId: guard.user.tenantId });
    if (prod) {
      inventoryId = prod._id;
      if (source === "In-Store Damage") {
        const prev = prod.quantity;
        prod.quantity = Math.max(0, prev - quantity);
        await prod.save();
        await StockMovement.create({
          tenantId: guard.user.tenantId,
          orgUnitId: prod.orgUnitId ?? null,
          inventoryItemId: prod._id,
          productName: prod.productName,
          type: "Out",
          sourceType: "MANUAL_ADJUSTMENT",
          quantity,
          previousQuantity: prev,
          newQuantity: prod.quantity,
          reason: "Logged as In-Store Damage defective",
          performedById: guard.user.id,
          performedByName: guard.user.name,
        });
      }
    }
  }

  const created = await Defective.create({
    tenantId: guard.user.tenantId,
    orgUnitId: guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null,
    inventoryId,
    productName,
    quantity,
    symptom: String(body?.symptom ?? "").trim(),
    source,
    sourceReference: String(body?.sourceReference ?? "").trim(),
    status: "Quarantined",
    createdById: guard.user.id,
    createdByName: guard.user.name,
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;

  const body = await req.json();
  const id = String(body?.id ?? "");
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid defective record id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Defective = getDefectiveProductModel(conn);
  const existing = await Defective.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Record not found" }, { status: 404 });

  const mc = enforceMakerChecker(existing.createdById, guard.user.id);
  if (mc) return mc;

  const resolution = body.status as "Repaired_Active" | "Scrapped";
  if (resolution !== "Repaired_Active" && resolution !== "Scrapped") {
    return NextResponse.json({ error: "Invalid resolution status" }, { status: 400 });
  }

  const repairCost = Math.max(0, Number(body.repairCost ?? 0));
  existing.status = resolution;
  existing.repairCost = repairCost;
  existing.resolvedById = new Types.ObjectId(guard.user.id);
  await existing.save();

  if (resolution === "Repaired_Active" && existing.inventoryId) {
    const Product = getInventoryProductModel(conn);
    const prod = await Product.findById(existing.inventoryId);
    if (prod) {
      const prev = prod.quantity;
      prod.quantity = prev + existing.quantity;
      await prod.save();
      await getStockMovementModel(conn).create({
        tenantId: guard.user.tenantId,
        orgUnitId: prod.orgUnitId ?? null,
        inventoryItemId: prod._id,
        productName: prod.productName,
        type: "In",
        sourceType: "MANUAL_ADD",
        quantity: existing.quantity,
        previousQuantity: prev,
        newQuantity: prod.quantity,
        reason: "Defective item repaired & restored to active stock",
        performedById: guard.user.id,
        performedByName: guard.user.name,
      });
    }
  }

  if (repairCost > 0) {
    const payStatus = (body.paymentStatus as "Pending" | "Partial" | "Paid") || "Paid";
    const paidAmt =
      payStatus === "Paid"
        ? repairCost
        : payStatus === "Pending"
          ? 0
          : Math.min(repairCost, Math.max(0, Number(body.paidAmount ?? 0)));
    await getBranchExpenseModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId: existing.orgUnitId ?? null,
      department: guard.user.department || "OPERATIONS",
      expenseType: "Repair Defect Piece",
      totalAmount: repairCost,
      paidAmount: paidAmt,
      paymentStatus: payStatus,
      description: `Repair cost for ${existing.productName} (${existing.quantity} pcs)`,
      paymentHistory:
        paidAmt > 0
          ? [
              {
                date: new Date(),
                amountPaid: paidAmt,
                paymentMode: String(body.paymentMode || "Cash"),
                notes: "Defective repair",
              },
            ]
          : [],
      createdById: guard.user.id,
      createdByName: guard.user.name,
    });
  }

  return NextResponse.json({ data: existing });
}
