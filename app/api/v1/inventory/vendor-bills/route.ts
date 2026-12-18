import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getBranchExpenseModel,
  getInventoryProductModel,
  getInventoryVendorModel,
  getStockMovementModel,
  getVendorBillModel,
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

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();

  const conn = await getCoreConnection();
  const scope = await resolveInventoryScope(conn, guard.user);
  const filter = buildInventoryScopeFilter(scope);
  if (search) {
    filter.$or = [
      { billNumber: { $regex: search, $options: "i" } },
      { vendorName: { $regex: search, $options: "i" } },
    ];
  }

  const Bill = getVendorBillModel(conn);
  const [rows, total, vendors, products] = await Promise.all([
    Bill.find(filter).sort({ billDate: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    Bill.countDocuments(filter),
    getInventoryVendorModel(conn).find(buildInventoryScopeFilter(scope)).select("_id vendorName").lean(),
    getInventoryProductModel(conn).find(buildInventoryScopeFilter(scope)).select("_id productName uniqueId costPrice gstPercent").lean(),
  ]);

  return NextResponse.json({ data: rows, meta: { total }, vendors, products });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;

  const body = await req.json();
  const vendorId = String(body?.vendorId ?? "");
  const inventoryId = String(body?.inventoryId ?? "");
  const qty = Math.max(1, Number(body?.quantityPurchased ?? 1));
  const defectivePieces = Math.max(0, Number(body?.defectivePieces ?? 0));
  const costPrice = Math.max(0, Number(body?.costPrice ?? 0));

  if (!Types.ObjectId.isValid(vendorId) || !Types.ObjectId.isValid(inventoryId)) {
    return NextResponse.json({ error: "Valid vendor and product are required" }, { status: 400 });
  }
  if (defectivePieces > qty) {
    return NextResponse.json({ error: "Defective pieces cannot exceed purchased quantity" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const vendor = await getInventoryVendorModel(conn).findOne({ _id: vendorId, tenantId: guard.user.tenantId });
  const product = await getInventoryProductModel(conn).findOne({ _id: inventoryId, tenantId: guard.user.tenantId });
  if (!vendor || !product) {
    return NextResponse.json({ error: "Vendor or product not found" }, { status: 404 });
  }

  const gstPercent = product.gstPercent ?? 18;
  const base = qty * costPrice;
  const totalAmount = base + (base * gstPercent) / 100;
  const paidAmount = Math.max(0, Number(body?.paidAmount ?? 0));
  const remainingAmount = Math.max(0, totalAmount - paidAmount);
  const billNumber = String(body?.billNumber || `PO-${Date.now().toString().slice(-6)}`).trim().toUpperCase();

  const netQty = qty - defectivePieces;
  const prevQty = product.quantity;
  product.quantity = prevQty + netQty;
  await product.save();

  const bill = await getVendorBillModel(conn).create({
    tenantId: guard.user.tenantId,
    orgUnitId: product.orgUnitId ?? null,
    vendorId: vendor._id,
    vendorName: vendor.vendorName,
    createdById: guard.user.id,
    createdByName: guard.user.name,
    billNumber,
    billDate: body?.billDate ? new Date(body.billDate) : new Date(),
    items: [
      {
        inventoryId: product._id,
        productName: product.productName,
        quantityPurchased: qty,
        defectivePieces,
        costPrice,
        gstPercent,
      },
    ],
    totalAmount,
    paidAmount,
    remainingAmount,
    paymentStatus: remainingAmount <= 0 ? "Paid" : paidAmount > 0 ? "Partial" : "Pending",
    billStatus: "ACTIVE",
    purchaseExpense: Boolean(body?.purchaseExpense),
  });

  if (netQty > 0) {
    await getStockMovementModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId: product.orgUnitId ?? null,
      inventoryItemId: product._id,
      productName: product.productName,
      type: "In",
      sourceType: "VENDOR_BILL",
      quantity: netQty,
      previousQuantity: prevQty,
      newQuantity: product.quantity,
      referenceCode: billNumber,
      reason: `Purchased from ${vendor.vendorName}`,
      performedById: guard.user.id,
      performedByName: guard.user.name,
    });
  }

  if (Boolean(body?.purchaseExpense)) {
    const exp = await getBranchExpenseModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId: product.orgUnitId ?? null,
      department: guard.user.department || "OPERATIONS",
      expenseType: "Vendor Purchase",
      totalAmount,
      paidAmount,
      paymentStatus: remainingAmount <= 0 ? "Paid" : paidAmount > 0 ? "Partial" : "Pending",
      description: `PO ${billNumber} — ${vendor.vendorName}`,
      purchaseBillId: bill._id,
      isPurchaseExpense: true,
      createdById: guard.user.id,
      createdByName: guard.user.name,
    });
    bill.branchExpenseId = exp._id;
    await bill.save();
  }

  return NextResponse.json({ data: bill }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 5);
  if (denied) return denied;

  const body = await req.json();
  const id = String(body?.id ?? "");
  if (!Types.ObjectId.isValid(id)) return NextResponse.json({ error: "Valid bill id required" }, { status: 400 });

  const conn = await getCoreConnection();
  const Bill = getVendorBillModel(conn);
  const bill = await Bill.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!bill) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

  const mc = enforceMakerChecker(bill.createdById, guard.user.id);
  if (mc) return mc;

  if (body.action === "void") {
    if (bill.billStatus === "VOIDED") return NextResponse.json({ error: "Already voided" }, { status: 400 });
    for (const item of bill.items) {
      const prod = await getInventoryProductModel(conn).findById(item.inventoryId);
      if (prod) {
        const net = item.quantityPurchased - item.defectivePieces;
        prod.quantity = Math.max(0, prod.quantity - net);
        await prod.save();
      }
    }
    bill.billStatus = "VOIDED";
    await bill.save();
    return NextResponse.json({ data: bill });
  }

  const amount = Math.max(0, Number(body.amountPaid ?? 0));
  bill.paidAmount += amount;
  bill.remainingAmount = Math.max(0, bill.totalAmount - bill.paidAmount);
  bill.paymentStatus = bill.remainingAmount <= 0 ? "Paid" : bill.paidAmount > 0 ? "Partial" : "Pending";
  await bill.save();

  return NextResponse.json({ data: bill });
}
