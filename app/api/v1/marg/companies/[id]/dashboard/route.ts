import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  getMargBillModel,
  getMargCashBankModel,
  getMargCompanyBankAccountModel,
  getMargCompanyModel,
  getMargItemModel,
  getMargLedgerModel,
  getMargVoucherModel,
} from "@/models/MargErp";
import { getMargProformaModel } from "@/models/MargProforma";
import { getMargGstRecordModel } from "@/models/MargGstRecord";
import { getMargExpenseModel } from "@/models/MargExpense";
import { round2 } from "@/lib/marg/decimal";
import { maskAccountNumber } from "@/lib/company/profile";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
    if (!guard.ok) return guard.response;

    const { id } = await context.params;
    const rawParam = decodeURIComponent(id || "").trim();
    const conn = await getCoreConnection();

    let company = Types.ObjectId.isValid(rawParam)
      ? await getMargCompanyModel(conn).findOne({ _id: rawParam, tenantId: guard.user.tenantId }).lean()
      : null;

    if (!company) {
      const allCompanies = await getMargCompanyModel(conn).find({ tenantId: guard.user.tenantId }).lean();
      const slugify = (s: string) =>
        (s || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
      const lower = rawParam.toLowerCase();
      company =
        allCompanies.find(
          (c) =>
            c.companyCode?.toLowerCase() === lower ||
            slugify(c.name) === lower ||
            c.name?.toLowerCase() === lower
        ) || null;
    }

    if (!company) {
      return NextResponse.json({ error: "Company not found" }, { status: 404 });
    }

    const companyId = String(company._id);
    const [bills, items, ledgers, cashBanks, vouchers, proformas, gstRecords, expenses] = await Promise.all([
      getMargBillModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, status: { $nin: ["DRAFT", "CANCELLED"] } })
        .sort({ billDate: -1 })
        .lean(),
      getMargItemModel(conn).find({ tenantId: guard.user.tenantId, companyId }).lean(),
      getMargLedgerModel(conn).find({ tenantId: guard.user.tenantId, companyId }).lean(),
      getMargCashBankModel(conn).find({ tenantId: guard.user.tenantId, companyId }).lean(),
      getMargVoucherModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, status: { $ne: "CANCELLED" } })
        .sort({ voucherDate: -1 })
        .limit(10)
        .lean(),
      getMargProformaModel(conn).countDocuments({ tenantId: guard.user.tenantId, companyId }),
      getMargGstRecordModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, isReversed: false })
        .lean(),
      getMargExpenseModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, status: "POSTED" })
        .sort({ expenseDate: -1, createdAt: -1 })
        .lean(),
    ]);

    const [parentCompany, bankDocs] = await Promise.all([
      company.parentCompanyId
        ? getMargCompanyModel(conn)
            .findOne({ _id: company.parentCompanyId, tenantId: guard.user.tenantId })
            .select("_id name abbreviation companyCode")
            .lean()
        : null,
      getMargCompanyBankAccountModel(conn)
        .find({ tenantId: guard.user.tenantId, companyId, isActive: true })
        .sort({ isDefault: -1, createdAt: 1 })
        .select("-accountNumberEncrypted")
        .lean(),
    ]);

    const bankAccounts = bankDocs.map((acc) => ({
      ...acc,
      accountNumberMasked: maskAccountNumber(acc.accountNumberLast4),
    }));

    const salesBills = bills.filter((b) => b.billType === "SALES");
    const purchaseBills = bills.filter((b) => b.billType === "PURCHASE");

    const totalSales = round2(salesBills.reduce((s, b) => s + (b.grandTotal || 0), 0));
    const totalReceivable = round2(salesBills.reduce((s, b) => s + (b.balanceDue || 0), 0));
    const totalPurchase = round2(purchaseBills.reduce((s, b) => s + (b.grandTotal || 0), 0));
    const unpaidExpenses = round2(expenses.reduce((s, e) => s + (e.balanceDue || 0), 0));
    const totalPayable = round2(purchaseBills.reduce((s, b) => s + (b.balanceDue || 0), 0) + unpaidExpenses);

    const cashBalance = round2(cashBanks.filter((c) => c.kind === "CASH").reduce((s, c) => s + (c.currentBalance || 0), 0));
    const bankBalance = round2(cashBanks.filter((c) => c.kind === "BANK").reduce((s, c) => s + (c.currentBalance || 0), 0));
    const cashBankBalance = round2(cashBalance + bankBalance);
    const stockValue = round2(items.reduce((s, i) => s + (i.currentStock || 0) * (i.purchaseRate || i.saleRate || 0), 0));

    const monthStr = new Date().toISOString().slice(0, 7);
    const totalExpenses = round2(expenses.reduce((s, e) => s + (e.totalAmount || 0), 0));
    const monthExpenses = round2(
      expenses
        .filter((e) => new Date(e.expenseDate).toISOString().slice(0, 7) === monthStr)
        .reduce((s, e) => s + (e.totalAmount || 0), 0)
    );
    const expenseTaxable = round2(
      expenses.reduce((s, e) => s + (e.isGstEligible ? e.taxableAmount || 0 : e.totalAmount || 0), 0)
    );

    const outputGst = round2(
      gstRecords
        .filter((r) => r.direction === "OUTPUT")
        .reduce((s, r) => s + (r.docType === "CREDIT_NOTE" ? -(r.totalTax || 0) : r.totalTax || 0), 0)
    );
    const gstInputCredit = round2(
      gstRecords
        .filter((r) => r.direction === "INPUT")
        .reduce((s, r) => s + (r.docType === "DEBIT_NOTE" ? -(r.totalTax || 0) : r.totalTax || 0), 0)
    );
    const gstLiability = round2(Math.max(0, outputGst - gstInputCredit));
    const netProfit = round2(
      salesBills.reduce((s, b) => s + (b.taxableAmount || b.subtotal || 0), 0) -
        purchaseBills.reduce((s, b) => s + (b.taxableAmount || b.subtotal || 0), 0) -
        expenseTaxable
    );

    return NextResponse.json({
      company,
      parentCompany,
      bankAccounts,
      stats: {
        totalSales,
        totalReceivable,
        totalPurchase,
        totalPayable,
        cashBalance,
        bankBalance,
        cashBankBalance,
        itemCount: items.length,
        stockValue,
        ledgerCount: ledgers.length,
        proformaCount: proformas,
        salesCount: salesBills.length,
        purchaseCount: purchaseBills.length,
        totalExpenses,
        monthExpenses,
        unpaidExpenses,
        expenseCount: expenses.length,
        gstLiability,
        gstInputCredit,
        netProfit,
      },
      recentBills: bills.slice(0, 8),
      recentVouchers: vouchers.slice(0, 8),
      recentExpenses: expenses.slice(0, 8),
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load company dashboard" },
      { status: 500 }
    );
  }
}
