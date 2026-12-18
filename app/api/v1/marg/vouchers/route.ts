import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargCashBankModel, getMargVoucherModel } from "@/models/MargErp";

async function syncBillPaymentStatus(conn: Awaited<ReturnType<typeof getCoreConnection>>, billId: string) {
  const Bill = getMargBillModel(conn);
  const Voucher = getMargVoucherModel(conn);
  const bill = await Bill.findById(billId);
  if (!bill) return;

  const vouchers = await Voucher.find({ billId }).lean();
  const paid = vouchers.reduce((s, v) => s + (v.amount || 0), 0);
  bill.paidAmount = paid;
  bill.balanceDue = Math.max(0, bill.grandTotal - paid);
  bill.paymentStatus = paid <= 0 ? "UNPAID" : paid >= bill.grandTotal ? "PAID" : "PARTIAL";
  await bill.save();
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const voucherType = req.nextUrl.searchParams.get("voucherType");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (voucherType) query.voucherType = voucherType;

  const data = await Voucher.find(query).sort({ voucherDate: -1, createdAt: -1 }).limit(200).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const voucherType: "RECEIPT" | "PAYMENT" = body.voucherType === "PAYMENT" ? "PAYMENT" : "RECEIPT";
  const count = await Voucher.countDocuments({ tenantId: guard.user.tenantId, voucherType });
  const prefix = voucherType === "RECEIPT" ? "RCT" : "PAY";
  const amount = Number(body.amount || 0);

  const created = await Voucher.create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    voucherNo: body.voucherNo || `${prefix}-${1001 + count}`,
    voucherType,
    voucherDate: body.voucherDate ? new Date(body.voucherDate) : new Date(),
    ledgerId: body.ledgerId,
    ledgerName: body.ledgerName,
    billId: body.billId || null,
    billNo: body.billNo || "",
    cashBankId: body.cashBankId,
    cashBankName: body.cashBankName,
    amount,
    mode: body.mode || "CASH",
    referenceNo: body.referenceNo || "",
    narration: body.narration || "",
  });

  // Update Cash/Bank Balance
  const cashDelta = voucherType === "RECEIPT" ? amount : -amount;
  await CashBank.updateOne({ _id: body.cashBankId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: cashDelta } });

  if (body.billId) {
    await syncBillPaymentStatus(conn, body.billId);
  }

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const existing = await Voucher.findOne({ _id: body.id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Voucher not found" }, { status: 404 });

  const oldAmount = existing.amount;
  const newAmount = body.amount !== undefined ? Number(body.amount) : oldAmount;
  const diff = newAmount - oldAmount;
  const cashDelta = existing.voucherType === "RECEIPT" ? diff : -diff;

  existing.amount = newAmount;
  if (body.referenceNo !== undefined) existing.referenceNo = body.referenceNo;
  if (body.narration !== undefined) existing.narration = body.narration;
  if (body.mode) existing.mode = body.mode;
  await existing.save();

  if (diff !== 0) {
    await CashBank.updateOne({ _id: existing.cashBankId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: cashDelta } });
  }
  if (existing.billId) {
    await syncBillPaymentStatus(conn, String(existing.billId));
  }

  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Payment", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Voucher = getMargVoucherModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const existing = await Voucher.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (existing) {
    const reverseCash = existing.voucherType === "RECEIPT" ? -existing.amount : existing.amount;
    await CashBank.updateOne({ _id: existing.cashBankId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: reverseCash } });
    const billId = existing.billId ? String(existing.billId) : null;
    await Voucher.deleteOne({ _id: id, tenantId: guard.user.tenantId });
    if (billId) await syncBillPaymentStatus(conn, billId);
  }
  return NextResponse.json({ ok: true });
}
