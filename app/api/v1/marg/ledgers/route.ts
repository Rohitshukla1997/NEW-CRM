import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargLedgerModel, getMargReturnModel, getMargVoucherModel } from "@/models/MargErp";
import { getMargExpenseModel } from "@/models/MargExpense";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Ledger = getMargLedgerModel(conn);
  const Bill = getMargBillModel(conn);
  const Voucher = getMargVoucherModel(conn);
  const Return = getMargReturnModel(conn);

  const ledgerId = req.nextUrl.searchParams.get("ledgerId");
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  const ledgers = await Ledger.find(query).sort({ createdAt: -1 }).lean();

  if (ledgerId) {
    const ledger = ledgers.find((l) => String(l._id) === ledgerId) || null;
    const billQ: Record<string, unknown> = { tenantId: guard.user.tenantId, ledgerId };
    if (companyId) billQ.companyId = companyId;
    const [bills, vouchers, returns, vendorExpenses] = await Promise.all([
      Bill.find(billQ).sort({ billDate: 1 }).lean(),
      Voucher.find(billQ).sort({ voucherDate: 1 }).lean(),
      Return.find(billQ).sort({ returnDate: 1 }).lean(),
      getMargExpenseModel(conn)
        .find({
          tenantId: guard.user.tenantId,
          ...(companyId ? { companyId } : {}),
          vendorLedgerId: ledgerId,
          status: "POSTED",
        })
        .sort({ expenseDate: 1 })
        .lean(),
    ]);

    const entries: {
      date: string;
      refNo: string;
      particulars: string;
      type: string;
      debit: number;
      credit: number;
      billTotal?: number;
      paidAmount?: number;
      balanceDue?: number;
    }[] = [];

    if (ledger && ledger.openingBalance > 0) {
      entries.push({
        date: new Date().toISOString(),
        refNo: "OPENING",
        particulars: "Opening Balance",
        type: "OPENING",
        debit: ledger.openingType === "DR" ? ledger.openingBalance : 0,
        credit: ledger.openingType === "CR" ? ledger.openingBalance : 0,
      });
    }

    for (const b of bills) {
      entries.push({
        date: String(b.billDate),
        refNo: b.billNo,
        particulars: `${b.billType === "SALES" ? "Sales Bill" : "Purchase Bill"} (${b.items.length} items)`,
        type: b.billType,
        debit: b.billType === "SALES" ? b.grandTotal : 0,
        credit: b.billType === "PURCHASE" ? b.grandTotal : 0,
        billTotal: b.grandTotal,
        paidAmount: b.paidAmount,
        balanceDue: b.balanceDue,
      });
    }

    for (const v of vouchers) {
      entries.push({
        date: String(v.voucherDate),
        refNo: v.voucherNo,
        particulars: `${v.voucherType} via ${v.cashBankName}${v.billNo ? ` (Agst ${v.billNo})` : ""}`,
        type: v.voucherType,
        debit: v.voucherType === "PAYMENT" ? v.amount : 0,
        credit: v.voucherType === "RECEIPT" ? v.amount : 0,
      });
    }

    for (const r of returns) {
      entries.push({
        date: String(r.returnDate),
        refNo: r.returnNo,
        particulars: `${r.returnType === "SALES_RETURN" ? "Sales Return (Credit Note)" : "Purchase Return (Debit Note)"}`,
        type: r.returnType,
        debit: r.returnType === "PURCHASE_RETURN" ? r.totalAmount : 0,
        credit: r.returnType === "SALES_RETURN" ? r.totalAmount : 0,
      });
    }

    for (const ex of vendorExpenses) {
      entries.push({
        date: String(ex.expenseDate),
        refNo: ex.expenseNo,
        particulars: `Expense (${ex.categoryName}): ${ex.title}`,
        type: "EXPENSE",
        debit: ex.paidAmount || 0,
        credit: ex.totalAmount || 0,
        billTotal: ex.totalAmount,
        paidAmount: ex.paidAmount,
        balanceDue: ex.balanceDue,
      });
    }

    entries.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    const totalDebit = entries.reduce((s, e) => s + e.debit, 0);
    const totalCredit = entries.reduce((s, e) => s + e.credit, 0);

    return NextResponse.json({
      data: ledgers,
      statement: {
        ledger,
        bills,
        entries,
        totalDebit,
        totalCredit,
        netBalance: totalDebit - totalCredit,
      },
    });
  }

  return NextResponse.json({ data: ledgers });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const created = await getMargLedgerModel(conn).create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    name: body.name,
    group: body.group || "SUNDRY_DEBTOR",
    mobile: body.mobile || "",
    email: body.email || "",
    gstin: body.gstin || "",
    address: body.address || "",
    city: body.city || "",
    creditLimit: Number(body.creditLimit || 0),
    openingBalance: Number(body.openingBalance || 0),
    openingType: body.openingType || "DR",
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...updates } = body;
  const conn = await getCoreConnection();
  const updated = await getMargLedgerModel(conn).findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const [billRef, voucherRef, returnRef] = await Promise.all([
    getMargBillModel(conn).exists({ tenantId: guard.user.tenantId, ledgerId: id, status: { $ne: "CANCELLED" } }),
    getMargVoucherModel(conn).exists({ tenantId: guard.user.tenantId, ledgerId: id, status: { $ne: "CANCELLED" } }),
    getMargReturnModel(conn).exists({ tenantId: guard.user.tenantId, ledgerId: id, status: { $ne: "CANCELLED" } }),
  ]);

  if (billRef || voucherRef || returnRef) {
    return NextResponse.json(
      { error: "Cannot delete ledger: referenced by existing bills, vouchers, or returns." },
      { status: 400 }
    );
  }

  await getMargLedgerModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
