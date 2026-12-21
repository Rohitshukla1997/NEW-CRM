import type { Connection } from "mongoose";
import {
  getMargBillModel,
  getMargCashBankModel,
  getMargContraModel,
  getMargItemModel,
  getMargVoucherModel,
} from "@/models/MargErp";
import {
  getMargAccountGroupModel,
  getMargAccountModel,
  getMargJournalLineModel,
  getMargJournalModel,
} from "@/models/MargAccounting";
import { round2 } from "@/lib/marg/decimal";

export type MargReportType =
  | "DAY_BOOK"
  | "CASH_BOOK"
  | "BANK_BOOK"
  | "TRIAL_BALANCE"
  | "PROFIT_AND_LOSS"
  | "BALANCE_SHEET"
  | "CASH_FLOW"
  | "OUTSTANDING_RECEIVABLE"
  | "OUTSTANDING_PAYABLE"
  | "STOCK_SUMMARY"
  | "LOW_STOCK"
  | "SALES_REGISTER"
  | "PURCHASE_REGISTER"
  | "RECEIPT_REGISTER"
  | "PAYMENT_REGISTER"
  | "CONTRA_REGISTER"
  | "JOURNAL_REGISTER";

export class MargReportService {
  static async generate(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      report: MargReportType;
      from?: Date;
      to?: Date;
    }
  ) {
    const dateRange: Record<string, Date> = {};
    if (params.from) dateRange.$gte = params.from;
    if (params.to) dateRange.$lte = params.to;
    const hasDateRange = Boolean(params.from || params.to);

    if (params.report === "OUTSTANDING_RECEIVABLE" || params.report === "OUTSTANDING_PAYABLE") {
      const billType = params.report === "OUTSTANDING_RECEIVABLE" ? "SALES" : "PURCHASE";
      return getMargBillModel(conn)
        .find({
          tenantId: params.tenantId,
          companyId: params.companyId,
          billType,
          status: { $nin: ["DRAFT", "CANCELLED"] },
          balanceDue: { $gt: 0 },
          ...(hasDateRange ? { billDate: dateRange } : {}),
        })
        .sort({ billDate: 1 })
        .lean();
    }

    if (params.report === "SALES_REGISTER" || params.report === "PURCHASE_REGISTER") {
      const billType = params.report === "SALES_REGISTER" ? "SALES" : "PURCHASE";
      return getMargBillModel(conn)
        .find({
          tenantId: params.tenantId,
          companyId: params.companyId,
          billType,
          status: { $nin: ["DRAFT", "CANCELLED"] },
          ...(hasDateRange ? { billDate: dateRange } : {}),
        })
        .sort({ billDate: -1 })
        .lean();
    }

    if (params.report === "RECEIPT_REGISTER" || params.report === "PAYMENT_REGISTER") {
      const voucherType = params.report === "RECEIPT_REGISTER" ? "RECEIPT" : "PAYMENT";
      return getMargVoucherModel(conn)
        .find({
          tenantId: params.tenantId,
          companyId: params.companyId,
          voucherType,
          status: { $ne: "CANCELLED" },
          ...(hasDateRange ? { voucherDate: dateRange } : {}),
        })
        .sort({ voucherDate: -1 })
        .lean();
    }

    if (params.report === "CONTRA_REGISTER") {
      return getMargContraModel(conn)
        .find({
          tenantId: params.tenantId,
          companyId: params.companyId,
          status: { $ne: "CANCELLED" },
          ...(hasDateRange ? { contraDate: dateRange } : {}),
        })
        .sort({ contraDate: -1 })
        .lean();
    }

    if (params.report === "STOCK_SUMMARY" || params.report === "LOW_STOCK") {
      const items = await getMargItemModel(conn)
        .find({ tenantId: params.tenantId, companyId: params.companyId, isActive: { $ne: false } })
        .sort({ name: 1 })
        .lean();
      const mapped = items.map((i) => ({
        ...i,
        stockValue: round2((i.currentStock || 0) * (i.purchaseRate || i.saleRate || 0)),
      }));
      if (params.report === "LOW_STOCK") {
        return mapped.filter((i) => (i.currentStock || 0) <= (i.minStock || 5));
      }
      return mapped;
    }

    // Accounting reports from posted journals
    const journals = await getMargJournalModel(conn)
      .find({
        tenantId: params.tenantId,
        companyId: params.companyId,
        postingStatus: "POSTED",
        ...(hasDateRange ? { voucherDate: dateRange } : {}),
      })
      .sort({ voucherDate: -1, createdAt: -1 })
      .lean();

    const journalIds = journals.map((j) => j._id);
    const [lines, accounts, groups] = await Promise.all([
      getMargJournalLineModel(conn).find({ journalId: { $in: journalIds } }).lean(),
      getMargAccountModel(conn).find({ tenantId: params.tenantId, companyId: params.companyId }).lean(),
      getMargAccountGroupModel(conn).find({ tenantId: params.tenantId, companyId: params.companyId }).lean(),
    ]);

    if (params.report === "DAY_BOOK" || params.report === "JOURNAL_REGISTER") {
      const filtered =
        params.report === "JOURNAL_REGISTER"
          ? journals.filter((j) => j.voucherType === "JOURNAL")
          : journals;
      const byJournal = new Map<string, typeof lines>();
      for (const l of lines) {
        const k = String(l.journalId);
        byJournal.set(k, [...(byJournal.get(k) || []), l]);
      }
      return filtered.map((j) => ({ ...j, lines: byJournal.get(String(j._id)) || [] }));
    }

    if (params.report === "CASH_BOOK" || params.report === "BANK_BOOK") {
      const kind = params.report === "CASH_BOOK" ? "CASH" : "BANK";
      const cashBanks = await getMargCashBankModel(conn)
        .find({ tenantId: params.tenantId, companyId: params.companyId, kind })
        .lean();
      const cbIds = new Set(cashBanks.map((c) => String(c._id)));
      const cbAccIds = new Set(
        accounts.filter((a) => a.cashBankId && cbIds.has(String(a.cashBankId))).map((a) => String(a._id))
      );
      const journalMap = new Map(journals.map((j) => [String(j._id), j]));
      return lines
        .filter((l) => cbAccIds.has(String(l.accountId)))
        .map((l) => {
          const j = journalMap.get(String(l.journalId));
          return {
            voucherNo: j?.voucherNo || "",
            voucherType: j?.voucherType || "",
            voucherDate: j?.voucherDate || null,
            accountName: l.accountName,
            debit: l.debit,
            credit: l.credit,
            narration: l.narration,
          };
        });
    }

    if (params.report === "CASH_FLOW") {
      const cashIn = round2(
        journals.filter((j) => j.voucherType === "RECEIPT").reduce((s, j) => s + j.debitTotal, 0)
      );
      const cashOut = round2(
        journals.filter((j) => j.voucherType === "PAYMENT").reduce((s, j) => s + j.creditTotal, 0)
      );
      const contraVol = round2(
        journals.filter((j) => j.voucherType === "CONTRA").reduce((s, j) => s + j.debitTotal, 0)
      );
      return {
        inflows: cashIn,
        outflows: cashOut,
        netCashFlow: round2(cashIn - cashOut),
        contraTransfers: contraVol,
      };
    }

    // Aggregate per account for Trial Balance / P&L / Balance Sheet
    const aggMap = new Map<string, { debit: number; credit: number }>();
    for (const l of lines) {
      const k = String(l.accountId);
      const cur = aggMap.get(k) || { debit: 0, credit: 0 };
      cur.debit = round2(cur.debit + l.debit);
      cur.credit = round2(cur.credit + l.credit);
      aggMap.set(k, cur);
    }

    const groupMap = new Map(groups.map((g) => [String(g._id), g.name]));
    const rows = accounts.map((a) => {
      const tx = aggMap.get(String(a._id)) || { debit: 0, credit: 0 };
      const opDr = a.openingType === "DR" ? a.openingBalance || 0 : 0;
      const opCr = a.openingType === "CR" ? a.openingBalance || 0 : 0;
      const totalDr = round2(opDr + tx.debit);
      const totalCr = round2(opCr + tx.credit);
      const net = round2(totalDr - totalCr);
      return {
        accountId: String(a._id),
        code: a.code,
        name: a.name,
        nature: a.nature,
        groupName: groupMap.get(String(a.groupId)) || "",
        debit: totalDr,
        credit: totalCr,
        closingDebit: net > 0 ? net : 0,
        closingCredit: net < 0 ? Math.abs(net) : 0,
      };
    });

    if (params.report === "TRIAL_BALANCE") {
      const activeRows = rows.filter((r) => r.debit > 0 || r.credit > 0);
      return {
        rows: activeRows,
        totalDebit: round2(activeRows.reduce((s, r) => s + r.closingDebit, 0)),
        totalCredit: round2(activeRows.reduce((s, r) => s + r.closingCredit, 0)),
      };
    }

    const incomeRows = rows.filter((r) => r.nature === "INCOME" && (r.debit > 0 || r.credit > 0));
    const expenseRows = rows.filter((r) => r.nature === "EXPENSE" && (r.debit > 0 || r.credit > 0));
    const totalIncome = round2(incomeRows.reduce((s, r) => s + (r.credit - r.debit), 0));
    const totalExpense = round2(expenseRows.reduce((s, r) => s + (r.debit - r.credit), 0));
    const netProfit = round2(totalIncome - totalExpense);

    if (params.report === "PROFIT_AND_LOSS") {
      return { incomeRows, expenseRows, totalIncome, totalExpense, netProfit };
    }

    // BALANCE_SHEET
    const assetRows = rows.filter((r) => r.nature === "ASSET" && (r.debit > 0 || r.credit > 0));
    const liabilityRows = rows.filter((r) => r.nature === "LIABILITY" && (r.debit > 0 || r.credit > 0));
    const totalAssets = round2(assetRows.reduce((s, r) => s + (r.debit - r.credit), 0));
    const totalLiabilities = round2(liabilityRows.reduce((s, r) => s + (r.credit - r.debit), 0));

    return {
      assetRows,
      liabilityRows,
      totalAssets,
      totalLiabilities,
      netProfit,
      totalLiabilitiesAndEquity: round2(totalLiabilities + netProfit),
    };
  }
}
