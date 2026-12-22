import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargCompanyModel, getMargVoucherModel } from "@/models/MargErp";
import { MargBillService } from "@/lib/marg/bill.service";
import { MargGSTService } from "@/lib/marg/gst.service";
import { round2 } from "@/lib/marg/decimal";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);
  const Voucher = getMargVoucherModel(conn);
  const billType = req.nextUrl.searchParams.get("billType");
  const companyId = req.nextUrl.searchParams.get("companyId");
  const status = req.nextUrl.searchParams.get("status");

  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (billType) query.billType = billType;
  if (companyId) query.companyId = companyId;
  if (status) query.status = status;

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
    status: b.status || "POSTED",
    linkedVouchers: voucherMap.get(String(b._id)) || [],
  }));

  return NextResponse.json({ data: enriched });
}

export async function POST(req: NextRequest) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "create" });
    if (!guard.ok) return guard.response;

    const body = await req.json();
    const conn = await getCoreConnection();

    if (!body.companyId) {
      return NextResponse.json({ error: "companyId is required" }, { status: 400 });
    }
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: body.companyId, tenantId: guard.user.tenantId })
      .lean();
    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const billType: "SALES" | "PURCHASE" = body.billType === "PURCHASE" ? "PURCHASE" : "SALES";
    const mode: "DRAFT" | "POST" = body.action === "SAVE_DRAFT" ? "DRAFT" : "POST";

    const created = await MargBillService.saveAndMaybePost(conn, {
      tenantId: guard.user.tenantId,
      companyId: body.companyId,
      billType,
      billDate: body.billDate ? new Date(body.billDate) : new Date(),
      billNo: body.billNo,
      series: body.series,
      ledgerId: body.ledgerId,
      ledgerName: body.ledgerName,
      partyGstin: body.partyGstin,
      placeOfSupply: body.placeOfSupply,
      billingAddress: body.billingAddress,
      shippingAddress: body.shippingAddress,
      warehouse: body.warehouse,
      paymentTerms: body.paymentTerms,
      supplyType: body.supplyType,
      isRcm: Boolean(body.isRcm),
      supplierInvoiceNo: body.supplierInvoiceNo,
      invoiceDiscount: Number(body.invoiceDiscount || 0),
      freight: Number(body.freight || 0),
      otherCharges: Number(body.otherCharges || 0),
      crDrNote: Number(body.crDrNote || 0),
      roundOff:
        body.roundOff === undefined || body.roundOff === null || body.roundOff === ""
          ? undefined
          : Number(body.roundOff),
      notes: body.notes || "",
      items: Array.isArray(body.items) ? body.items : [],
      userId: guard.user.id,
      mode,
      idempotencyKey: body.idempotencyKey,
    });

    return NextResponse.json({ data: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save bill" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action as string | undefined;

    const requiredAction =
      action === "APPROVE"
        ? "approve"
        : action === "CANCEL"
          ? "cancel"
          : "update";
    const guard = await guardApiRoute(req, { resourceType: "Invoice", action: requiredAction });
    if (!guard.ok) return guard.response;

    const conn = await getCoreConnection();
    const Bill = getMargBillModel(conn);
    const existing = await Bill.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!existing) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

    const companyId = String(existing.companyId || body.companyId || "");

    if (action === "APPROVE") {
      const approved = await MargBillService.approveBill(conn, {
        tenantId: guard.user.tenantId,
        companyId,
        billId: String(existing._id),
        approverId: guard.user.id,
      });
      return NextResponse.json({ data: approved });
    }

    if (action === "POST") {
      const posted = await MargBillService.postExistingBill(conn, {
        tenantId: guard.user.tenantId,
        companyId,
        billId: String(existing._id),
        userId: guard.user.id,
      });
      return NextResponse.json({ data: posted });
    }

    if (action === "CANCEL") {
      const cancelled = await MargBillService.cancelBill(conn, {
        tenantId: guard.user.tenantId,
        companyId,
        billId: String(existing._id),
        userId: guard.user.id,
        reason: body.reason,
      });
      return NextResponse.json({ data: cancelled });
    }

    // Editing draft or non-posted metadata
    if (existing.status === "POSTED" && Array.isArray(body.items)) {
      return NextResponse.json(
        { error: "Posted bills cannot be edited directly. Cancel & reverse or issue a Credit/Debit Note." },
        { status: 400 }
      );
    }

    if (body.notes !== undefined) existing.notes = body.notes;
    if (body.billDate) existing.billDate = new Date(body.billDate);
    if (body.ledgerId) existing.ledgerId = body.ledgerId;
    if (body.ledgerName) existing.ledgerName = body.ledgerName;
    if (body.placeOfSupply !== undefined) existing.placeOfSupply = body.placeOfSupply;
    if (body.partyGstin !== undefined) existing.partyGstin = body.partyGstin;
    if (body.supplierInvoiceNo !== undefined) existing.supplierInvoiceNo = body.supplierInvoiceNo;

    if (Array.isArray(body.items) && existing.status === "DRAFT") {
      const company = await getMargCompanyModel(conn)
        .findOne({ _id: companyId, tenantId: guard.user.tenantId })
        .lean();
      const defaultReg = company?.gstRegistrations?.find((r) => r.isDefault) || company?.gstRegistrations?.[0];
      const calc = MargGSTService.calculateInvoice({
        lines: body.items,
        supplierGstin: defaultReg?.gstin || company?.gstin,
        supplierState: defaultReg?.stateCode || company?.state,
        placeOfSupply: existing.placeOfSupply,
        partyGstin: existing.partyGstin,
        supplyType: existing.supplyType,
        isRcm: existing.isRcm,
        freight: Number(body.freight ?? existing.freight ?? 0),
        otherCharges: Number(body.otherCharges ?? existing.otherCharges ?? 0),
      });
      existing.items = calc.lines.map((l) => ({
        itemId: l.itemId ? (l.itemId as unknown as typeof existing.items[0]["itemId"]) : null,
        itemName: l.itemName,
        code: l.code,
        hsnCode: l.hsnCode,
        qty: l.qty,
        rate: l.rate,
        discountPct: l.discountPct,
        taxableAmount: l.taxableAmount,
        gstPct: l.gstPct,
        cgstPct: l.cgstPct,
        sgstPct: l.sgstPct,
        igstPct: l.igstPct,
        cessPct: l.cessPct,
        cgstAmount: l.cgstAmount,
        sgstAmount: l.sgstAmount,
        igstAmount: l.igstAmount,
        cessAmount: l.cessAmount,
        amount: l.lineTotal,
      }));
      existing.subtotal = calc.subtotal;
      existing.taxableAmount = calc.taxableAmount;
      existing.taxAmount = round2(calc.cgstTotal + calc.sgstTotal + calc.igstTotal + calc.cessTotal);
      existing.cgstTotal = calc.cgstTotal;
      existing.sgstTotal = calc.sgstTotal;
      existing.igstTotal = calc.igstTotal;
      existing.cessTotal = calc.cessTotal;
      existing.roundOff = calc.roundOff;
      existing.discountAmount = calc.totalDiscount;
      existing.grandTotal = calc.grandTotal;
      existing.balanceDue = Math.max(0, calc.grandTotal - existing.paidAmount);
    }

    await existing.save();
    return NextResponse.json({ data: existing });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update bill" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Invoice", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Bill = getMargBillModel(conn);

  const existing = await Bill.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ ok: true });

  if (existing.status === "POSTED") {
    return NextResponse.json(
      { error: "Posted bills cannot be deleted. Use Cancel to reverse accounting & stock." },
      { status: 400 }
    );
  }

  await Bill.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
