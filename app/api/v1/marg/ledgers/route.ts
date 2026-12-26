import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargBillModel, getMargLedgerModel, getMargReturnModel, getMargVoucherModel } from "@/models/MargErp";
import { getMargExpenseModel } from "@/models/MargExpense";
import { LEDGER_FILTER_KEYS, listLedgers } from "@/lib/marg/ledger-list";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Ledger = getMargLedgerModel(conn);
  const Bill = getMargBillModel(conn);
  const Voucher = getMargVoucherModel(conn);
  const Return = getMargReturnModel(conn);

  const params = req.nextUrl.searchParams;
  const ledgerId = params.get("ledgerId");
  const companyId = params.get("companyId");

  // Paged mode (Ledger Creation table): search, filter, sort and page on the server.
  // Without ?page the endpoint keeps returning every ledger, which pickers elsewhere rely on.
  if (params.has("page") && !ledgerId) {
    const filters: Record<string, string[]> = {};
    for (const key of LEDGER_FILTER_KEYS) {
      const values = params.getAll(key);
      if (values.length) filters[key] = values;
    }
    const result = await listLedgers(conn, {
      tenantId: guard.user.tenantId,
      companyId,
      page: Number(params.get("page")) || 1,
      limit: Number(params.get("limit")) || 10,
      search: params.get("search") || "",
      sort: params.get("sort"),
      order: params.get("order"),
      filters,
    });
    return NextResponse.json(result);
  }
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) query.companyId = companyId;
  const ledgers = await Ledger.find(query).sort({ createdAt: -1 }).lean();

  if (ledgerId) {
    const ledger = ledgers.find((l) => String(l._id) === ledgerId) || null;
    const billQ: Record<string, unknown> = { tenantId: guard.user.tenantId, ledgerId };
    if (companyId) billQ.companyId = companyId;

    // Optional period (YYYY-MM-DD, inclusive). Entries before `from` roll into the opening balance.
    const parseDay = (v: string | null, endOfDay: boolean) => {
      if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
      const d = new Date(`${v}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}`);
      return Number.isNaN(d.getTime()) ? null : d;
    };
    const from = parseDay(params.get("from"), false);
    const to = parseDay(params.get("to"), true);

    // Only documents that actually hit the books: drafts, approved-but-unposted and cancelled ones are left out.
    const [bills, vouchers, returns, vendorExpenses] = await Promise.all([
      Bill.find({ ...billQ, status: "POSTED" }).sort({ billDate: 1 }).lean(),
      Voucher.find({ ...billQ, status: { $nin: ["DRAFT", "CANCELLED"] } }).sort({ voucherDate: 1 }).lean(),
      Return.find({ ...billQ, status: { $ne: "CANCELLED" } }).sort({ returnDate: 1 }).lean(),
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

    type Entry = {
      date: string;
      refNo: string;
      particulars: string;
      type: string;
      debit: number;
      credit: number;
      billTotal?: number;
      paidAmount?: number;
      balanceDue?: number;
    };
    const all: Entry[] = [];

    for (const b of bills) {
      all.push({
        date: new Date(b.billDate).toISOString(),
        refNo: b.billNo,
        particulars: `${b.billType === "SALES" ? "Sales Bill" : "Purchase Bill"} (${b.items.length} item${b.items.length === 1 ? "" : "s"})`,
        type: b.billType,
        debit: b.billType === "SALES" ? b.grandTotal : 0,
        credit: b.billType === "PURCHASE" ? b.grandTotal : 0,
        billTotal: b.grandTotal,
        paidAmount: b.paidAmount,
        balanceDue: b.balanceDue,
      });
    }
    for (const v of vouchers) {
      all.push({
        date: new Date(v.voucherDate).toISOString(),
        refNo: v.voucherNo,
        particulars: `${v.voucherType === "RECEIPT" ? "Receipt" : "Payment"} via ${v.cashBankName}${v.billNo ? ` (Agst ${v.billNo})` : ""}`,
        type: v.voucherType,
        debit: v.voucherType === "PAYMENT" ? v.amount : 0,
        credit: v.voucherType === "RECEIPT" ? v.amount : 0,
      });
    }
    for (const r of returns) {
      all.push({
        date: new Date(r.returnDate).toISOString(),
        refNo: r.returnNo,
        particulars: r.returnType === "SALES_RETURN" ? "Sales Return (Credit Note)" : "Purchase Return (Debit Note)",
        type: r.returnType,
        debit: r.returnType === "PURCHASE_RETURN" ? r.totalAmount : 0,
        credit: r.returnType === "SALES_RETURN" ? r.totalAmount : 0,
      });
    }
    for (const ex of vendorExpenses) {
      all.push({
        date: new Date(ex.expenseDate).toISOString(),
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
    all.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

    // Signed balances: positive = Dr, negative = Cr.
    const ledgerOpening = ledger ? (ledger.openingBalance || 0) * (ledger.openingType === "CR" ? -1 : 1) : 0;
    let openingBalance = ledgerOpening;
    const entries: Entry[] = [];
    for (const e of all) {
      const t = new Date(e.date).getTime();
      if (from && t < from.getTime()) openingBalance += e.debit - e.credit;
      else if (!to || t <= to.getTime()) entries.push(e);
    }
    const round2 = (n: number) => Math.round(n * 100) / 100;
    const totalDebit = round2(entries.reduce((sum, e) => sum + e.debit, 0));
    const totalCredit = round2(entries.reduce((sum, e) => sum + e.credit, 0));
    openingBalance = round2(openingBalance);
    const closingBalance = round2(openingBalance + totalDebit - totalCredit);

    return NextResponse.json({
      data: ledgers,
      statement: {
        ledger,
        from: from ? params.get("from") : null,
        to: to ? params.get("to") : null,
        openingBalance,
        entries,
        totalDebit,
        totalCredit,
        closingBalance,
        netBalance: closingBalance,
      },
    });
  }

  return NextResponse.json({ data: ledgers });
}

const TEXT_FIELDS = [
  "name", "group", "mobile", "email", "gstin", "address", "city", "openingType", "balancingMethod",
  "mailTo", "pinCode", "state", "country", "website", "contactPerson", "designation", "phoneOffice",
  "phoneResidence", "fax", "gstHeading", "ledgerType", "pan", "regNo",
] as const;
const NUMBER_FIELDS = ["creditLimit", "openingBalance"] as const;
const DATE_FIELDS = ["gstinDate", "regNoExpiry", "ledgerDate"] as const;

/** Pick only known ledger fields from a request body, normalising types. */
function ledgerFields(body: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const k of TEXT_FIELDS) if (typeof body[k] === "string") out[k] = (body[k] as string).trim();
  for (const k of NUMBER_FIELDS) if (body[k] !== undefined && body[k] !== "") out[k] = Number(body[k]) || 0;
  for (const k of DATE_FIELDS) {
    if (body[k] === undefined) continue;
    const d = body[k] ? new Date(String(body[k])) : null;
    out[k] = d && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof body.isHidden === "boolean") out.isHidden = body.isHidden;
  for (const k of ["gstin", "pan"]) if (typeof out[k] === "string") out[k] = (out[k] as string).toUpperCase();
  for (const k of ["mobile", "phoneOffice", "phoneResidence", "fax"]) if (typeof out[k] === "string") out[k] = (out[k] as string).replace(/\D/g, "");
  // Empty strings would fail enum validation; let schema defaults apply instead.
  for (const k of ["group", "openingType", "balancingMethod", "gstHeading", "ledgerType"]) if (out[k] === "") delete out[k];
  // Ledgers are for parties in India only.
  out.country = "India";
  // Credit limit is only meaningful for customers (Sundry Debtors).
  if (out.group === "SUNDRY_CREDITOR") out.creditLimit = 0;
  // Opening balance side follows the group: customers Dr, suppliers Cr.
  if (out.group) out.openingType = out.group === "SUNDRY_CREDITOR" ? "CR" : "DR";
  return out;
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const created = await getMargLedgerModel(conn).create({
    ...ledgerFields(body),
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const updated = await getMargLedgerModel(conn).findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: ledgerFields(body) },
    { returnDocument: "after", runValidators: true }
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
