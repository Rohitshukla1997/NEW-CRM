import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargItemModel } from "@/models/MargErp";
import { getMargProformaModel } from "@/models/MargProforma";

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const data = await getMargProformaModel(conn)
      .find({ tenantId: guard.user.tenantId })
      .sort({ docDate: -1, createdAt: -1 })
      .limit(200)
      .lean();

    return NextResponse.json({ data });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to load" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const conn = await getCoreConnection();
    const Proforma = getMargProformaModel(conn);

    const docType: "PROFORMA" | "QUOTATION" = body.docType === "QUOTATION" ? "QUOTATION" : "PROFORMA";
    const count = await Proforma.countDocuments({ tenantId: guard.user.tenantId, docType });
    const prefix = docType === "PROFORMA" ? "PI" : "QT";
    const lines = Array.isArray(body.items) ? body.items : [];

    let subtotal = 0;
    let discountAmount = 0;
    let taxAmount = 0;

    const computedLines = lines.map((l: { itemId?: string; itemName: string; code?: string; qty: number; rate: number; discountPct?: number; gstPct?: number }) => {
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
      return {
        itemId: l.itemId || null,
        itemName: l.itemName,
        code: l.code || "",
        qty,
        rate,
        discountPct: discPct,
        gstPct,
        amount,
      };
    });

    const grandTotal = Math.round(subtotal - discountAmount + taxAmount);

    const created = await Proforma.create({
      tenantId: guard.user.tenantId,
      docNo: body.docNo || `${prefix}-${1001 + count}`,
      docType,
      docDate: body.docDate ? new Date(body.docDate) : new Date(),
      ledgerId: body.ledgerId,
      ledgerName: body.ledgerName,
      items: computedLines,
      subtotal: Math.round(subtotal),
      discountAmount: Math.round(discountAmount),
      taxAmount: Math.round(taxAmount),
      grandTotal,
      notes: body.notes || "",
      status: "DRAFT",
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to create" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "update" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const conn = await getCoreConnection();
    const Proforma = getMargProformaModel(conn);

    const existing = await Proforma.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!existing) return NextResponse.json({ error: "Document not found" }, { status: 404 });

    if (body.action === "CONVERT") {
      if (existing.status === "CONVERTED") {
        return NextResponse.json({ error: `Already converted to ${existing.convertedBillNo}` }, { status: 400 });
      }
      const targetType: "SALES" | "PURCHASE" = body.targetType === "PURCHASE" ? "PURCHASE" : "SALES";
      const Bill = getMargBillModel(conn);
      const Item = getMargItemModel(conn);

      const count = await Bill.countDocuments({ tenantId: guard.user.tenantId, billType: targetType });
      const prefix = targetType === "SALES" ? "SB" : "PB";
      const billNo = `${prefix}-${1001 + count}`;

      for (const l of existing.items) {
        if (l.itemId) {
          const delta = targetType === "SALES" ? -l.qty : l.qty;
          await Item.updateOne({ _id: l.itemId, tenantId: guard.user.tenantId }, { $inc: { currentStock: delta } });
        }
      }

      const createdBill = await Bill.create({
        tenantId: guard.user.tenantId,
        billNo,
        billType: targetType,
        billDate: new Date(),
        ledgerId: existing.ledgerId,
        ledgerName: existing.ledgerName,
        items: existing.items,
        subtotal: existing.subtotal,
        discountAmount: existing.discountAmount,
        taxAmount: existing.taxAmount,
        grandTotal: existing.grandTotal,
        paidAmount: 0,
        balanceDue: existing.grandTotal,
        paymentStatus: "UNPAID",
        notes: `Converted from ${existing.docNo}${existing.notes ? ` · ${existing.notes}` : ""}`,
      });

      existing.status = "CONVERTED";
      existing.convertedToType = targetType;
      existing.convertedBillId = createdBill._id;
      existing.convertedBillNo = billNo;
      await existing.save();

      return NextResponse.json({ data: existing, convertedBill: createdBill });
    }

    if (body.docType) existing.docType = body.docType;
    if (body.docDate) existing.docDate = new Date(body.docDate);
    if (body.ledgerId) existing.ledgerId = body.ledgerId;
    if (body.ledgerName) existing.ledgerName = body.ledgerName;
    if (body.notes !== undefined) existing.notes = body.notes;
    await existing.save();

    return NextResponse.json({ data: existing });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to update" }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "delete" });
    if (!guard.ok) return guard.response;

    const id = req.nextUrl.searchParams.get("id");
    const conn = await getCoreConnection();
    await getMargProformaModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Failed to delete" }, { status: 500 });
  }
}
