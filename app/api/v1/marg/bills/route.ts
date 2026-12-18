import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargItemModel, getMargVoucherModel } from "@/models/MargErp";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);
  const Voucher = getMargVoucherModel(conn);
  const billType = req.nextUrl.searchParams.get("billType");

  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (billType) query.billType = billType;

  const [bills, vouchers] = await Promise.all([
    Bill.find(query).sort({ billDate: -1, createdAt: -1 }).limit(200).lean(),
    Voucher.find({ tenantId: guard.user.tenantId, billId: { $ne: null } }).lean(),
  ]);

  const voucherMap = new Map<string, typeof vouchers>();
  for (const v of vouchers) {
    const k = String(v.billId);
    voucherMap.set(k, [...(voucherMap.get(k) || []), v]);
  }

  const enriched = bills.map((b) => ({
    ...b,
    linkedVouchers: voucherMap.get(String(b._id)) || [],
  }));

  return NextResponse.json({ data: enriched });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);
  const Item = getMargItemModel(conn);

  const billType: "SALES" | "PURCHASE" = body.billType === "PURCHASE" ? "PURCHASE" : "SALES";
  const count = await Bill.countDocuments({ tenantId: guard.user.tenantId, billType });
  const prefix = billType === "SALES" ? "SB" : "PB";
  const lines = Array.isArray(body.items) ? body.items : [];

  let subtotal = 0;
  let discountAmount = 0;
  let taxAmount = 0;

  const computedLines = [];
  for (const l of lines) {
    const qty = Number(l.qty || 1);
    const rate = Number(l.rate || 0);
    const discPct = Number(l.discountPct || 0);
    const gstPct = Number(l.gstPct ?? 18);
    const base = qty * rate;
    const disc = (base * discPct) / 100;
    const taxable = base - disc;
    const tax = (taxable * gstPct) / 100;
    const amount = Math.round(taxable + tax);
    subtotal += base;
    discountAmount += disc;
    taxAmount += tax;
    computedLines.push({
      itemId: l.itemId || null,
      itemName: l.itemName,
      code: l.code || "",
      qty,
      rate,
      discountPct: discPct,
      gstPct,
      amount,
    });

    if (l.itemId) {
      const delta = billType === "SALES" ? -qty : qty;
      await Item.updateOne({ _id: l.itemId, tenantId: guard.user.tenantId }, { $inc: { currentStock: delta } });
    }
  }

  const grandTotal = Math.round(subtotal - discountAmount + taxAmount);

  const created = await Bill.create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    billNo: body.billNo || `${prefix}-${1001 + count}`,
    billType,
    billDate: body.billDate ? new Date(body.billDate) : new Date(),
    ledgerId: body.ledgerId,
    ledgerName: body.ledgerName,
    items: computedLines,
    subtotal: Math.round(subtotal),
    discountAmount: Math.round(discountAmount),
    taxAmount: Math.round(taxAmount),
    grandTotal,
    paidAmount: 0,
    balanceDue: grandTotal,
    paymentStatus: "UNPAID",
    notes: body.notes || "",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, notes, billDate, ledgerId, ledgerName } = body;
  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);

  const existing = await Bill.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

  if (notes !== undefined) existing.notes = notes;
  if (billDate) existing.billDate = new Date(billDate);
  if (ledgerId) existing.ledgerId = ledgerId;
  if (ledgerName) existing.ledgerName = ledgerName;
  await existing.save();

  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);
  const Item = getMargItemModel(conn);

  const existing = await Bill.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (existing) {
    for (const l of existing.items) {
      if (l.itemId) {
        const reverseDelta = existing.billType === "SALES" ? l.qty : -l.qty;
        await Item.updateOne({ _id: l.itemId, tenantId: guard.user.tenantId }, { $inc: { currentStock: reverseDelta } });
      }
    }
    await Bill.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  }
  return NextResponse.json({ ok: true });
}
