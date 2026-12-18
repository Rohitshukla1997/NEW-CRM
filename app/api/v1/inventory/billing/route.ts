import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getDefectiveProductModel,
  getInventoryClientModel,
  getInventoryProductModel,
  getProductDeliveryModel,
  getProductReplacementModel,
  getSalesReturnModel,
  getStockMovementModel,
} from "@/models/InventorySuite";
import { getUserModel } from "@/models/User";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  enforceMakerChecker,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

function makeDocCode(prefix: string): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  const rand = Math.floor(100 + Math.random() * 899);
  return `${prefix}-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const { searchParams } = new URL(req.url);
  const scanBarcode = searchParams.get("scanBarcode");
  const replacementsForId = searchParams.get("replacementsForId");
  const conn = await getCoreConnection();

  if (scanBarcode) {
    const product = await getInventoryProductModel(conn)
      .findOne({
        tenantId: guard.user.tenantId,
        $or: [
          { barcodeNumber: scanBarcode.trim() },
          { uniqueId: scanBarcode.trim().toUpperCase() },
        ],
      })
      .lean();
    if (!product) return NextResponse.json({ error: "Barcode not found" }, { status: 404 });
    if (product.quantity <= 0) {
      return NextResponse.json({ error: "Product out of stock" }, { status: 400 });
    }
    return NextResponse.json({ data: product });
  }

  if (replacementsForId && Types.ObjectId.isValid(replacementsForId)) {
    const replacements = await getProductReplacementModel(conn)
      .find({ tenantId: guard.user.tenantId, deliveryId: replacementsForId })
      .sort({ replacementDate: -1 })
      .lean();
    return NextResponse.json({ data: replacements });
  }

  const page = Math.max(1, Number(searchParams.get("page") ?? 1));
  const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit") ?? 10)));
  const search = (searchParams.get("search") ?? "").trim();
  const paymentStatus = (searchParams.get("paymentStatus") ?? "ALL").trim();
  const deliveryStatus = (searchParams.get("deliveryStatus") ?? "ALL").trim();
  const fromDate = searchParams.get("fromDate");
  const toDate = searchParams.get("toDate");

  const scope = await resolveInventoryScope(conn, guard.user);
  const baseFilter = buildInventoryScopeFilter(scope);
  const filter: Record<string, unknown> = { ...baseFilter };

  if (paymentStatus && paymentStatus !== "ALL") filter.paymentStatus = paymentStatus;
  if (deliveryStatus && deliveryStatus !== "ALL") filter.deliveryStatus = deliveryStatus;
  if (fromDate || toDate) {
    const range: Record<string, Date> = {};
    if (fromDate) range.$gte = new Date(fromDate);
    if (toDate) range.$lte = new Date(`${toDate}T23:59:59.999Z`);
    filter.createdAt = range;
  }
  if (search) {
    filter.$or = [
      { invoiceNumber: { $regex: search, $options: "i" } },
      { clientName: { $regex: search, $options: "i" } },
      { clientPhone: { $regex: search, $options: "i" } },
    ];
  }

  const Delivery = getProductDeliveryModel(conn);
  const [rows, total, statsAgg, products, clients, deptHeads] = await Promise.all([
    Delivery.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Delivery.countDocuments(filter),
    Delivery.aggregate<{
      totalBills: number;
      totalRevenue: number;
      totalCollected: number;
      totalPending: number;
    }>([
      { $match: { ...baseFilter, deliveryStatus: { $ne: "Cancelled" } } },
      {
        $group: {
          _id: null,
          totalBills: { $sum: 1 },
          totalRevenue: { $sum: "$totalAmount" },
          totalCollected: { $sum: "$paidAmount" },
          totalPending: { $sum: "$remainingAmount" },
        },
      },
    ]),
    getInventoryProductModel(conn)
      .find({ ...buildInventoryScopeFilter(scope), quantity: { $gt: 0 } })
      .select("_id uniqueId barcodeNumber productName sellingPrice costPrice gstPercent quantity")
      .sort({ productName: 1 })
      .lean(),
    getInventoryClientModel(conn)
      .find(buildInventoryScopeFilter(scope))
      .select("_id clientName phone email billingAddress clientGSTIN clientStatus")
      .sort({ clientName: 1 })
      .limit(50)
      .lean(),
    getUserModel(conn)
      .find({ tenantId: guard.user.tenantId, hierarchyLevel: 4, isActive: true })
      .select("_id name department orgUnitId orgUnitName")
      .sort({ name: 1 })
      .lean(),
  ]);

  return NextResponse.json({
    data: rows,
    meta: { total },
    stats: statsAgg[0] ?? {
      totalBills: 0,
      totalRevenue: 0,
      totalCollected: 0,
      totalPending: 0,
    },
    products,
    clients,
    departmentHeads: deptHeads.map((d) => ({
      id: String(d._id),
      name: d.name,
      department: d.department,
      orgUnitId: d.orgUnitId ? String(d.orgUnitId) : "",
      orgUnitName: d.orgUnitName ?? "",
    })),
    actorId: guard.user.id,
    actorLevel: guard.user.hierarchyLevel ?? 7,
    actorDepartment: guard.user.department || "SALES",
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Delivery = getProductDeliveryModel(conn);
  const Product = getInventoryProductModel(conn);
  const StockMovement = getStockMovementModel(conn);

  // 1. Record Installment Payment (Maker-Checker enforced)
  if (body?.kind === "record_payment") {
    const denied = requireMaxLevel(guard.user, 6);
    if (denied) return denied;
    const delivery = await Delivery.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!delivery) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

    const mc = enforceMakerChecker(delivery.createdById, guard.user.id);
    if (mc) return mc;

    const amount = Number(body.amount ?? 0);
    if (amount <= 0 || delivery.paymentStatus === "Paid" || amount > delivery.remainingAmount) {
      return NextResponse.json({ error: "Invalid payment amount" }, { status: 400 });
    }

    delivery.paidAmount += amount;
    delivery.remainingAmount = Math.max(0, delivery.totalAmount - delivery.paidAmount);
    delivery.paymentStatus =
      delivery.remainingAmount <= 0 ? "Paid" : delivery.paidAmount > 0 ? "Partial" : "Pending";
    delivery.payments = [
      ...delivery.payments,
      {
        date: new Date(),
        amount,
        mode: String(body.mode || "UPI"),
        note: String(body.note || ""),
        recordedBy: guard.user.name,
      },
    ];
    await delivery.save();
    return NextResponse.json({ data: delivery });
  }

  // 2. Cancel Delivery & Restore Stock (Maker-Checker enforced)
  if (body?.kind === "cancel") {
    const denied = requireMaxLevel(guard.user, 5);
    if (denied) return denied;
    const delivery = await Delivery.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!delivery) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

    const mc = enforceMakerChecker(delivery.createdById, guard.user.id);
    if (mc) return mc;

    if (delivery.deliveryStatus === "Cancelled") {
      return NextResponse.json({ error: "Already cancelled" }, { status: 400 });
    }

    for (const item of delivery.items) {
      const remainingToRestore = Math.max(0, item.quantity - (item.returnedQuantity || 0));
      if (remainingToRestore > 0) {
        await Product.findOneAndUpdate(
          { _id: item.inventoryItemId },
          { $inc: { quantity: remainingToRestore } }
        );
      }
    }
    await StockMovement.deleteMany({
      tenantId: guard.user.tenantId,
      referenceCode: delivery.invoiceNumber,
    });
    delivery.deliveryStatus = "Cancelled";
    delivery.cancellationReason = String(body.reason || "Cancelled by manager");
    await delivery.save();
    return NextResponse.json({ data: delivery });
  }

  // 3. Sales Return (Functional -> Stock In, Defective -> Quarantined) with Maker-Checker
  if (body?.kind === "return") {
    const denied = requireMaxLevel(guard.user, 5);
    if (denied) return denied;
    const delivery = await Delivery.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!delivery) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
    if (delivery.deliveryStatus === "Cancelled") {
      return NextResponse.json({ error: "Cannot return a cancelled bill" }, { status: 400 });
    }

    const mc = enforceMakerChecker(delivery.createdById, guard.user.id);
    if (mc) return mc;

    const condition = (body.condition === "Defective" ? "Defective" : "Functional") as
      | "Functional"
      | "Defective";
    const reason = String(body.reason || "Customer return");
    const targetItemId = body.inventoryItemId ? String(body.inventoryItemId) : null;

    let totalRefund = 0;
    const returnedProducts = [];

    for (const item of delivery.items) {
      if (targetItemId && String(item.inventoryItemId) !== targetItemId) continue;
      const maxReturnable = Math.max(0, item.quantity - (item.returnedQuantity || 0));
      const retQty = Math.min(maxReturnable, Math.max(1, Number(body.quantity ?? maxReturnable)));
      if (retQty <= 0) continue;

      const perUnitWithTax =
        (item.lineBase + item.lineGst) / Math.max(1, item.quantity);
      const refundAmt = perUnitWithTax * retQty;
      totalRefund += refundAmt;
      item.returnedQuantity = (item.returnedQuantity || 0) + retQty;

      if (condition === "Defective") {
        await getDefectiveProductModel(conn).create({
          tenantId: guard.user.tenantId,
          orgUnitId: delivery.orgUnitId ?? null,
          inventoryId: item.inventoryItemId,
          productName: item.productName,
          quantity: retQty,
          symptom: reason,
          status: "Quarantined",
          source: "Customer Return",
          sourceReference: delivery.invoiceNumber,
          createdById: guard.user.id,
          createdByName: guard.user.name,
        });
      } else {
        const updatedProd = await Product.findOneAndUpdate(
          { _id: item.inventoryItemId },
          { $inc: { quantity: retQty } },
          { returnDocument: "after" }
        );
        if (updatedProd) {
          await StockMovement.create({
            tenantId: guard.user.tenantId,
            orgUnitId: updatedProd.orgUnitId ?? null,
            inventoryItemId: updatedProd._id,
            productName: updatedProd.productName,
            type: "In",
            sourceType: "CUSTOMER_RETURN",
            quantity: retQty,
            previousQuantity: updatedProd.quantity - retQty,
            newQuantity: updatedProd.quantity,
            referenceCode: delivery.invoiceNumber,
            reason,
            performedById: guard.user.id,
            performedByName: guard.user.name,
          });
        }
      }

      returnedProducts.push({
        inventoryId: item.inventoryItemId,
        productName: item.productName,
        quantity: retQty,
        condition,
        reason,
        amountRefunded: refundAmt,
      });
    }

    if (returnedProducts.length === 0) {
      return NextResponse.json({ error: "No returnable items left on this invoice" }, { status: 400 });
    }

    const debtCancelled = Math.min(delivery.remainingAmount, totalRefund);
    const excessCash = Math.max(0, totalRefund - debtCancelled);
    const actualCashRefunded = Math.min(delivery.paidAmount, excessCash);

    delivery.remainingAmount = Math.max(0, delivery.remainingAmount - debtCancelled);
    delivery.paidAmount = Math.max(0, delivery.paidAmount - actualCashRefunded);
    delivery.totalAmount = Math.max(0, delivery.totalAmount - totalRefund);
    const allReturned = delivery.items.every((i) => (i.returnedQuantity || 0) >= i.quantity);
    delivery.returnStatus = allReturned ? "Returned" : "Partially Returned";
    if (allReturned) delivery.deliveryStatus = "Returned";
    if (delivery.totalAmount <= 0) delivery.paymentStatus = "Refunded";
    delivery.markModified("items");
    await delivery.save();

    const salesReturn = await getSalesReturnModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId: delivery.orgUnitId ?? null,
      deliveryId: delivery._id,
      clientId: delivery.clientId ?? null,
      returnNumber: makeDocCode("RTN"),
      returnedProducts,
      totalRefundAmount: totalRefund,
      actualCashRefunded,
      debtCancelled,
      createdById: guard.user.id,
      createdByName: guard.user.name,
    });

    return NextResponse.json({ data: delivery, salesReturn });
  }

  // 4. Product Replacement (Maker-Checker enforced)
  if (body?.kind === "replace") {
    const denied = requireMaxLevel(guard.user, 5);
    if (denied) return denied;
    const delivery = await Delivery.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!delivery) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

    const mc = enforceMakerChecker(delivery.createdById, guard.user.id);
    if (mc) return mc;

    const oldItem = delivery.items.find(
      (i) => String(i.inventoryItemId) === String(body.oldInventoryId)
    );
    const replaceQty = Math.max(1, Number(body.replaceQty ?? 1));
    if (!oldItem || replaceQty > oldItem.quantity - (oldItem.returnedQuantity || 0)) {
      return NextResponse.json({ error: "Invalid old item or quantity" }, { status: 400 });
    }

    const newProd = await Product.findOneAndUpdate(
      {
        _id: body.newInventoryId,
        tenantId: guard.user.tenantId,
        quantity: { $gte: replaceQty },
      },
      { $inc: { quantity: -replaceQty } },
      { returnDocument: "after" }
    );
    if (!newProd) {
      return NextResponse.json({ error: "Insufficient replacement product stock" }, { status: 400 });
    }

    const condition = (body.condition === "Defective" ? "Defective" : "Functional") as
      | "Functional"
      | "Defective";
    const reason = String(body.reason || "Product replacement");

    if (condition === "Defective") {
      await getDefectiveProductModel(conn).create({
        tenantId: guard.user.tenantId,
        orgUnitId: delivery.orgUnitId ?? null,
        inventoryId: oldItem.inventoryItemId,
        productName: oldItem.productName,
        quantity: replaceQty,
        symptom: reason,
        status: "Quarantined",
        source: "Customer Return",
        sourceReference: delivery.invoiceNumber,
        createdById: guard.user.id,
        createdByName: guard.user.name,
      });
    } else {
      await Product.findOneAndUpdate(
        { _id: oldItem.inventoryItemId },
        { $inc: { quantity: replaceQty } }
      );
    }

    await StockMovement.create({
      tenantId: guard.user.tenantId,
      orgUnitId: newProd.orgUnitId ?? null,
      inventoryItemId: newProd._id,
      productName: newProd.productName,
      type: "Out",
      sourceType: "PRODUCT_REPLACEMENT",
      quantity: replaceQty,
      previousQuantity: newProd.quantity + replaceQty,
      newQuantity: newProd.quantity,
      referenceCode: delivery.invoiceNumber,
      reason,
      performedById: guard.user.id,
      performedByName: guard.user.name,
    });

    const returnedCredit = oldItem.unitPrice * replaceQty;
    const replacementDebit = newProd.sellingPrice * replaceQty;
    const priceDifference = replacementDebit - returnedCredit;

    const amountCollected = priceDifference > 0 ? Number(body.amountCollected ?? priceDifference) : 0;
    const amountRefunded = priceDifference < 0 ? Math.abs(priceDifference) : 0;

    if (priceDifference > 0) {
      delivery.totalAmount += priceDifference;
      delivery.paidAmount += amountCollected;
      delivery.remainingAmount = Math.max(0, delivery.totalAmount - delivery.paidAmount);
    } else if (priceDifference < 0) {
      delivery.totalAmount = Math.max(0, delivery.totalAmount - amountRefunded);
      delivery.remainingAmount = Math.max(0, delivery.totalAmount - delivery.paidAmount);
    }
    delivery.replacementStatus = "Replaced";
    await delivery.save();

    const replacement = await getProductReplacementModel(conn).create({
      tenantId: guard.user.tenantId,
      orgUnitId: delivery.orgUnitId ?? null,
      deliveryId: delivery._id,
      clientId: delivery.clientId ?? null,
      replacementNumber: makeDocCode("REP"),
      returnedProduct: {
        inventoryId: oldItem.inventoryItemId,
        productName: oldItem.productName,
        quantity: replaceQty,
        condition,
        reason,
        unitPrice: oldItem.unitPrice,
        totalCreditAmount: returnedCredit,
      },
      replacementProduct: {
        inventoryId: newProd._id,
        productName: newProd.productName,
        quantity: replaceQty,
        unitPrice: newProd.sellingPrice,
        totalDebitAmount: replacementDebit,
      },
      priceDifference,
      amountCollected,
      amountRefunded,
      paymentMode: String(body.paymentMode || "Cash"),
      performedByName: guard.user.name,
    });

    return NextResponse.json({ data: delivery, replacement });
  }

  // 5. Create New Multi-Product Billing / Delivery with Atomic $expr Stock Deduction
  const clientName = String(body?.clientName ?? "").trim();
  const rawItems: Array<{
    productId: string;
    quantity: number;
    unitPrice?: number;
    cgst?: number;
    sgst?: number;
    igst?: number;
    macIds?: string[];
  }> = Array.isArray(body?.items)
    ? body.items
    : body?.productId
      ? [
          {
            productId: String(body.productId),
            quantity: Number(body.quantity ?? 1),
            unitPrice: body.unitPrice !== undefined ? Number(body.unitPrice) : undefined,
          },
        ]
      : [];

  if (!clientName || rawItems.length === 0) {
    return NextResponse.json(
      { error: "Client name and at least one product are required" },
      { status: 400 }
    );
  }

  // Prevent duplicate product rows
  const seenProdIds = new Set<string>();
  for (const row of rawItems) {
    if (!Types.ObjectId.isValid(row.productId)) {
      return NextResponse.json({ error: "Invalid product selected" }, { status: 400 });
    }
    if (seenProdIds.has(row.productId)) {
      return NextResponse.json({ error: "Duplicate product in bill rows" }, { status: 400 });
    }
    seenProdIds.add(row.productId);
  }

  const billItems = [];
  let totalBase = 0;
  let totalGst = 0;
  const deductedRollback: Array<{ id: Types.ObjectId; qty: number }> = [];

  for (const row of rawItems) {
    const qty = Math.max(1, Number(row.quantity) || 1);
    const updatedProd = await Product.findOneAndUpdate(
      {
        _id: new Types.ObjectId(row.productId),
        tenantId: new Types.ObjectId(guard.user.tenantId),
        $expr: { $gte: ["$quantity", qty] },
      },
      { $inc: { quantity: -qty } },
      { returnDocument: "after" }
    );

    if (!updatedProd) {
      // Rollback any earlier deductions in this multi-item bill
      for (const rb of deductedRollback) {
        await Product.updateOne({ _id: rb.id }, { $inc: { quantity: rb.qty } });
      }
      return NextResponse.json(
        { error: "Insufficient stock for one or more products" },
        { status: 400 }
      );
    }

    deductedRollback.push({ id: updatedProd._id, qty });

    const unitPrice = row.unitPrice !== undefined ? Number(row.unitPrice) : updatedProd.sellingPrice;
    const cgst = row.cgst !== undefined ? Number(row.cgst) : (updatedProd.gstPercent || 0) / 2;
    const sgst = row.sgst !== undefined ? Number(row.sgst) : (updatedProd.gstPercent || 0) / 2;
    const igst = row.igst !== undefined ? Number(row.igst) : 0;
    const gstPct = cgst + sgst + igst;
    const lineBase = unitPrice * qty;
    const lineGst = (lineBase * gstPct) / 100;

    totalBase += lineBase;
    totalGst += lineGst;

    billItems.push({
      inventoryItemId: updatedProd._id,
      productName: updatedProd.productName,
      uniqueId: updatedProd.uniqueId,
      quantity: qty,
      returnedQuantity: 0,
      unitPrice,
      costPrice: updatedProd.costPrice,
      gstPercent: gstPct,
      cgst,
      sgst,
      igst,
      macIds: Array.isArray(row.macIds) ? row.macIds : [],
      lineBase,
      lineGst,
    });
  }

  const install = Math.max(0, Number(body.installationCharges ?? 0));
  const deliveryCharge = Math.max(0, Number(body.deliveryCharges ?? 0));
  const rawDiscount = Math.max(0, Number(body.discount ?? 0));
  const discount =
    body.discountType === "percentage"
      ? Math.min(totalBase + totalGst, ((totalBase + totalGst) * Math.min(100, rawDiscount)) / 100)
      : rawDiscount;

  const totalAmount = Math.max(0, totalBase + totalGst + install + deliveryCharge - discount);
  const paidAmount =
    body.paidAmount !== undefined
      ? Math.min(totalAmount, Math.max(0, Number(body.paidAmount)))
      : totalAmount;
  const remainingAmount = Math.max(0, totalAmount - paidAmount);

  const count = await Delivery.countDocuments({ tenantId: guard.user.tenantId });
  const invoiceNumber = `INV-${1001 + count}-${Date.now().toString().slice(-4)}`;

  const clientId =
    body.clientId && Types.ObjectId.isValid(body.clientId)
      ? new Types.ObjectId(body.clientId)
      : null;

  let resolvedOrgUnitId =
    guard.user.orgUnitId && Types.ObjectId.isValid(guard.user.orgUnitId)
      ? new Types.ObjectId(guard.user.orgUnitId)
      : null;
  let resolvedDepartment = String(body.department || guard.user.department || "SALES");

  if (body.departmentHeadId && Types.ObjectId.isValid(body.departmentHeadId)) {
    const head = await getUserModel(conn)
      .findOne({ _id: body.departmentHeadId, tenantId: guard.user.tenantId })
      .select("orgUnitId department")
      .lean();
    if (head) {
      resolvedOrgUnitId = head.orgUnitId ?? resolvedOrgUnitId;
      resolvedDepartment = head.department || resolvedDepartment;
    }
  }

  const created = await Delivery.create({
    tenantId: guard.user.tenantId,
    orgUnitId: resolvedOrgUnitId,
    department: resolvedDepartment,
    createdById: guard.user.id,
    createdByName: guard.user.name,
    invoiceNumber,
    clientId,
    clientName,
    clientPhone: String(body.clientPhone ?? "").trim(),
    clientEmail: String(body.clientEmail ?? "").trim(),
    deliveryAddress: String(body.deliveryAddress ?? "").trim(),
    clientGSTIN: String(body.clientGSTIN ?? "").trim().toUpperCase(),
    clientSource: body.clientSource || "In-Store",
    deliveryDate: body.deliveryDate ? new Date(body.deliveryDate) : new Date(),
    items: billItems,
    baseAmount: totalBase,
    gstAmount: totalGst,
    discount,
    installationCharges: install,
    deliveryCharges: deliveryCharge,
    totalAmount,
    paidAmount,
    remainingAmount,
    modeOfPayment: body.modeOfPayment || "Cash",
    paymentStatus: remainingAmount <= 0 ? "Paid" : paidAmount > 0 ? "Partial" : "Pending",
    deliveryStatus: body.deliveryStatus || "Delivered",
    payments:
      paidAmount > 0
        ? [
            {
              date: new Date(),
              amount: paidAmount,
              mode: body.modeOfPayment || "Cash",
              note: "Initial bill payment",
              recordedBy: guard.user.name,
            },
          ]
        : [],
  });

  // Log StockMovement for each product & reactivate INACTIVE client
  for (const bi of billItems) {
    const prodAfter = await Product.findById(bi.inventoryItemId).select("quantity orgUnitId").lean();
    await StockMovement.create({
      tenantId: guard.user.tenantId,
      orgUnitId: prodAfter?.orgUnitId ?? null,
      inventoryItemId: bi.inventoryItemId,
      productName: bi.productName,
      type: "Out",
      sourceType: "CUSTOMER_DELIVERY",
      quantity: bi.quantity,
      previousQuantity: (prodAfter?.quantity ?? 0) + bi.quantity,
      newQuantity: prodAfter?.quantity ?? 0,
      referenceCode: invoiceNumber,
      reason: `Billed to ${clientName}`,
      performedById: guard.user.id,
      performedByName: guard.user.name,
    });
  }

  if (clientId) {
    await getInventoryClientModel(conn).updateOne(
      { _id: clientId, clientStatus: "INACTIVE" },
      { $set: { clientStatus: "ACTIVE" } }
    );
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const id = String(body?.id ?? "");
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid delivery id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const updates: Record<string, unknown> = {};
  if (body.deliveryStatus) updates.deliveryStatus = body.deliveryStatus;
  if (body.deliveryAddress !== undefined) updates.deliveryAddress = String(body.deliveryAddress).trim();
  if (body.clientName) updates.clientName = String(body.clientName).trim();
  if (body.clientPhone !== undefined) updates.clientPhone = String(body.clientPhone).trim();
  if (body.clientEmail !== undefined) updates.clientEmail = String(body.clientEmail).trim();

  const updated = await getProductDeliveryModel(conn).findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  );

  if (!updated) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });
  return NextResponse.json({ data: updated });
}
