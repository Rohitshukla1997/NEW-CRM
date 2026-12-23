import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargProformaModel } from "@/models/MargProforma";
import { getMargCompanyModel } from "@/models/MargErp";
import { MargBillService } from "@/lib/marg/bill.service";
import { MargGSTService } from "@/lib/marg/gst.service";
import { listProforma } from "@/lib/marg/proforma-list";
import { round2 } from "@/lib/marg/decimal";

type ProformaLineInput = {
  itemId?: string | null;
  itemName: string;
  code?: string;
  hsnCode?: string;
  batchNo?: string;
  note?: string;
  qty: number;
  rate: number;
  discountPct?: number;
  gstPct?: number;
};

async function computeProformaTotals(
  conn: Awaited<ReturnType<typeof getCoreConnection>>,
  tenantId: string,
  body: {
    companyId?: string | null;
    placeOfSupply?: string;
    partyGstin?: string;
    supplyType?: "REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED";
    isRcm?: boolean;
    freight?: number;
    otherCharges?: number;
    crDrNote?: number;
    roundOff?: number | null;
    items: ProformaLineInput[];
  }
) {
  const lines = body.items;
  const company = body.companyId
    ? await getMargCompanyModel(conn).findOne({ _id: body.companyId, tenantId }).lean()
    : null;

  if (company && lines.length > 0) {
    const defaultReg = company.gstRegistrations?.find((r) => r.isDefault) || company.gstRegistrations?.[0];
    const calc = MargGSTService.calculateInvoice({
      lines: lines.map((l) => ({
        itemId: l.itemId || null,
        itemName: l.itemName,
        code: l.code || "",
        hsnCode: l.hsnCode || "",
        qty: Number(l.qty || 1),
        rate: Number(l.rate || 0),
        discountPct: Number(l.discountPct || 0),
        gstPct: Number(l.gstPct ?? 18),
      })),
      supplierGstin: defaultReg?.gstin || company.gstin,
      supplierState: defaultReg?.stateCode || company.state,
      placeOfSupply: body.placeOfSupply,
      partyGstin: body.partyGstin,
      supplyType: body.supplyType,
      isRcm: Boolean(body.isRcm),
      freight: Number(body.freight || 0),
      otherCharges: Number(body.otherCharges || 0),
      crDrNote: Number(body.crDrNote || 0),
      roundOff: body.roundOff === undefined ? null : body.roundOff,
    });

    const computedLines = lines.map((l, idx) => {
      const calcLine = calc.lines[idx];
      return {
        itemId: l.itemId || null,
        itemName: l.itemName,
        code: l.code || "",
        hsnCode: l.hsnCode || "",
        batchNo: l.batchNo || "",
        note: l.note || "",
        qty: Number(l.qty || 1),
        rate: Number(l.rate || 0),
        discountPct: Number(l.discountPct || 0),
        gstPct: Number(l.gstPct ?? 18),
        amount: calcLine ? round2(calcLine.lineTotal) : 0,
      };
    });

    return {
      computedLines,
      subtotal: round2(calc.subtotal),
      discountAmount: round2(calc.totalDiscount),
      taxableAmount: round2(calc.taxableAmount),
      cgstTotal: round2(calc.cgstTotal),
      sgstTotal: round2(calc.sgstTotal),
      igstTotal: round2(calc.igstTotal),
      taxAmount: round2(calc.cgstTotal + calc.sgstTotal + calc.igstTotal),
      freight: round2(calc.freight),
      otherCharges: round2(calc.otherCharges),
      crDrNote: round2(calc.crDrNote),
      roundOff: round2(calc.roundOff),
      grandTotal: round2(calc.grandTotal),
    };
  }

  let subtotal = 0;
  let discountAmount = 0;
  let taxAmount = 0;
  const computedLines = lines.map((l) => {
    const qty = Number(l.qty || 1);
    const rate = Number(l.rate || 0);
    const discPct = Number(l.discountPct || 0);
    const gstPct = Number(l.gstPct ?? 18);
    const base = qty * rate;
    const disc = (base * discPct) / 100;
    const taxable = base - disc;
    const tax = (taxable * gstPct) / 100;
    const amount = round2(taxable + tax);
    subtotal += base;
    discountAmount += disc;
    taxAmount += tax;
    return {
      itemId: l.itemId || null,
      itemName: l.itemName,
      code: l.code || "",
      hsnCode: l.hsnCode || "",
      batchNo: l.batchNo || "",
      note: l.note || "",
      qty,
      rate,
      discountPct: discPct,
      gstPct,
      amount,
    };
  });
  const freight = round2(Number(body.freight || 0));
  const otherCharges = round2(Number(body.otherCharges || 0));
  const crDrNote = round2(Number(body.crDrNote || 0));
  const taxableAmount = round2(subtotal - discountAmount);
  const rawTotal = taxableAmount + taxAmount + freight + otherCharges + crDrNote;
  const roundOff = body.roundOff != null ? round2(Number(body.roundOff)) : round2(Math.round(rawTotal) - rawTotal);
  const grandTotal = round2(rawTotal + roundOff);

  return {
    computedLines,
    subtotal: round2(subtotal),
    discountAmount: round2(discountAmount),
    taxableAmount,
    cgstTotal: 0,
    sgstTotal: 0,
    igstTotal: 0,
    taxAmount: round2(taxAmount),
    freight,
    otherCharges,
    crDrNote,
    roundOff,
    grandTotal,
  };
}

export async function GET(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const params = req.nextUrl.searchParams;
    const result = await listProforma(conn, {
      tenantId: guard.user.tenantId,
      companyId: params.get("companyId"),
      page: Number(params.get("page")) || 1,
      limit: Number(params.get("limit")) || 10,
      search: params.get("search") || "",
      sort: params.get("sort"),
      order: params.get("order"),
      docType: params.get("docType"),
      status: params.get("status"),
    });

    return NextResponse.json(result);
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
    const totals = await computeProformaTotals(conn, guard.user.tenantId, {
      companyId: body.companyId || null,
      placeOfSupply: body.placeOfSupply,
      partyGstin: body.partyGstin,
      supplyType: body.supplyType,
      isRcm: body.isRcm,
      freight: body.freight,
      otherCharges: body.otherCharges,
      crDrNote: body.crDrNote,
      roundOff: body.roundOff,
      items: lines,
    });

    const created = await Proforma.create({
      tenantId: guard.user.tenantId,
      companyId: body.companyId || null,
      docNo: body.docNo || `${prefix}-${1001 + count}`,
      docType,
      docDate: body.docDate ? new Date(body.docDate) : new Date(),
      ledgerId: body.ledgerId,
      ledgerName: body.ledgerName,
      partyGstin: body.partyGstin || "",
      placeOfSupply: body.placeOfSupply || "",
      supplyType: body.supplyType || "REGULAR",
      isRcm: Boolean(body.isRcm),
      items: totals.computedLines,
      taxableAmount: totals.taxableAmount,
      cgstTotal: totals.cgstTotal,
      sgstTotal: totals.sgstTotal,
      igstTotal: totals.igstTotal,
      freight: totals.freight,
      otherCharges: totals.otherCharges,
      crDrNote: totals.crDrNote,
      roundOff: totals.roundOff,
      subtotal: totals.subtotal,
      discountAmount: totals.discountAmount,
      taxAmount: totals.taxAmount,
      grandTotal: totals.grandTotal,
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
      if (!existing.companyId) {
        return NextResponse.json({ error: "Proforma must belong to a company to convert." }, { status: 400 });
      }
      const targetType: "SALES" | "PURCHASE" = body.targetType === "PURCHASE" ? "PURCHASE" : "SALES";

      const createdBill = await MargBillService.saveAndMaybePost(conn, {
        tenantId: guard.user.tenantId,
        companyId: String(existing.companyId),
        billType: targetType,
        billDate: new Date(),
        ledgerId: String(existing.ledgerId),
        ledgerName: existing.ledgerName,
        partyGstin: existing.partyGstin || "",
        placeOfSupply: existing.placeOfSupply || "",
        supplyType: existing.supplyType || "REGULAR",
        isRcm: Boolean(existing.isRcm),
        freight: Number(existing.freight || 0),
        otherCharges: Number(existing.otherCharges || 0),
        crDrNote: Number(existing.crDrNote || 0),
        roundOff: existing.roundOff ?? undefined,
        notes: `Converted from ${existing.docNo}${existing.notes ? ` · ${existing.notes}` : ""}`,
        items: existing.items.map((l) => ({
          itemId: l.itemId ? String(l.itemId) : null,
          itemName: l.itemName,
          code: l.code,
          hsnCode: l.hsnCode || "",
          batchNo: l.batchNo || "",
          qty: l.qty,
          rate: l.rate,
          discountPct: l.discountPct,
          gstPct: l.gstPct,
        })),
        userId: guard.user.id,
        mode: "POST",
        idempotencyKey: `PROFORMA_CONVERT_${String(existing._id)}`,
      });

      existing.status = "CONVERTED";
      existing.convertedToType = targetType;
      existing.convertedBillId = createdBill._id;
      existing.convertedBillNo = createdBill.billNo;
      await existing.save();

      return NextResponse.json({ data: existing, convertedBill: createdBill });
    }

    if (body.docType) existing.docType = body.docType;
    if (body.docDate) existing.docDate = new Date(body.docDate);
    if (body.expiryDate !== undefined) existing.expiryDate = body.expiryDate ? new Date(body.expiryDate) : null;
    if (body.status && ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"].includes(body.status)) {
      existing.status = body.status;
    }
    if (body.ledgerId) existing.ledgerId = body.ledgerId;
    if (body.ledgerName) existing.ledgerName = body.ledgerName;
    if (body.partyGstin !== undefined) existing.partyGstin = body.partyGstin;
    if (body.placeOfSupply !== undefined) existing.placeOfSupply = body.placeOfSupply;
    if (body.supplyType !== undefined) existing.supplyType = body.supplyType;
    if (body.isRcm !== undefined) existing.isRcm = Boolean(body.isRcm);
    if (body.notes !== undefined) existing.notes = body.notes;

    if (Array.isArray(body.items) && existing.status !== "CONVERTED") {
      const totals = await computeProformaTotals(conn, guard.user.tenantId, {
        companyId: existing.companyId ? String(existing.companyId) : null,
        placeOfSupply: existing.placeOfSupply,
        partyGstin: existing.partyGstin,
        supplyType: existing.supplyType,
        isRcm: existing.isRcm,
        freight: body.freight !== undefined ? body.freight : existing.freight,
        otherCharges: body.otherCharges !== undefined ? body.otherCharges : existing.otherCharges,
        crDrNote: body.crDrNote !== undefined ? body.crDrNote : existing.crDrNote,
        roundOff: body.roundOff !== undefined ? body.roundOff : null,
        items: body.items,
      });
      existing.items = totals.computedLines.map((l) => ({
        ...l,
        itemId: l.itemId ? new Types.ObjectId(l.itemId) : null,
      }));
      existing.taxableAmount = totals.taxableAmount;
      existing.cgstTotal = totals.cgstTotal;
      existing.sgstTotal = totals.sgstTotal;
      existing.igstTotal = totals.igstTotal;
      existing.freight = totals.freight;
      existing.otherCharges = totals.otherCharges;
      existing.crDrNote = totals.crDrNote;
      existing.roundOff = totals.roundOff;
      existing.subtotal = totals.subtotal;
      existing.discountAmount = totals.discountAmount;
      existing.taxAmount = totals.taxAmount;
      existing.grandTotal = totals.grandTotal;
    }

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
