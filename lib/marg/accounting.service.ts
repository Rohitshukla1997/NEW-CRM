import { Types, type ClientSession, type Connection } from "mongoose";
import {
  getMargAccountGroupModel,
  getMargAccountModel,
  getMargJournalLineModel,
  getMargJournalModel,
  type AccountNature,
  type MargJournalTransactionType,
} from "@/models/MargAccounting";
import type { IMargCashBank, IMargLedger } from "@/models/MargErp";
import { fromPaise, toPaise } from "@/lib/marg/decimal";
import { MargFinancialYearService } from "@/lib/marg/financial-year.service";

const DEFAULT_GROUPS: Array<{ code: string; name: string; nature: AccountNature }> = [
  { code: "CAPITAL", name: "Capital Account", nature: "LIABILITY" },
  { code: "CURRENT_LIABILITIES", name: "Current Liabilities", nature: "LIABILITY" },
  { code: "LOANS", name: "Loans (Liability)", nature: "LIABILITY" },
  { code: "FIXED_ASSETS", name: "Fixed Assets", nature: "ASSET" },
  { code: "CURRENT_ASSETS", name: "Current Assets", nature: "ASSET" },
  { code: "BANK_ACCOUNTS", name: "Bank Accounts", nature: "ASSET" },
  { code: "CASH_IN_HAND", name: "Cash in Hand", nature: "ASSET" },
  { code: "SUNDRY_DEBTORS", name: "Sundry Debtors", nature: "ASSET" },
  { code: "SUNDRY_CREDITORS", name: "Sundry Creditors", nature: "LIABILITY" },
  { code: "SALES_ACCOUNTS", name: "Sales Accounts", nature: "INCOME" },
  { code: "PURCHASE_ACCOUNTS", name: "Purchase Accounts", nature: "EXPENSE" },
  { code: "DIRECT_EXPENSES", name: "Direct Expenses", nature: "EXPENSE" },
  { code: "INDIRECT_EXPENSES", name: "Indirect Expenses", nature: "EXPENSE" },
  { code: "DIRECT_INCOME", name: "Direct Income", nature: "INCOME" },
  { code: "INDIRECT_INCOME", name: "Indirect Income", nature: "INCOME" },
  { code: "GST_ACCOUNTS", name: "Duties & Taxes (GST)", nature: "LIABILITY" },
];

const DEFAULT_SYSTEM_ACCOUNTS: Array<{
  code: string;
  name: string;
  groupCode: string;
  nature: AccountNature;
}> = [
  { code: "SALES", name: "Sales Account", groupCode: "SALES_ACCOUNTS", nature: "INCOME" },
  { code: "PURCHASE", name: "Purchase Account", groupCode: "PURCHASE_ACCOUNTS", nature: "EXPENSE" },
  { code: "OUTPUT_CGST", name: "Output CGST", groupCode: "GST_ACCOUNTS", nature: "LIABILITY" },
  { code: "OUTPUT_SGST", name: "Output SGST", groupCode: "GST_ACCOUNTS", nature: "LIABILITY" },
  { code: "OUTPUT_IGST", name: "Output IGST", groupCode: "GST_ACCOUNTS", nature: "LIABILITY" },
  { code: "OUTPUT_CESS", name: "Output Cess", groupCode: "GST_ACCOUNTS", nature: "LIABILITY" },
  { code: "INPUT_CGST", name: "Input CGST", groupCode: "GST_ACCOUNTS", nature: "ASSET" },
  { code: "INPUT_SGST", name: "Input SGST", groupCode: "GST_ACCOUNTS", nature: "ASSET" },
  { code: "INPUT_IGST", name: "Input IGST", groupCode: "GST_ACCOUNTS", nature: "ASSET" },
  { code: "ROUND_OFF", name: "Round Off", groupCode: "INDIRECT_EXPENSES", nature: "EXPENSE" },
  { code: "CASH_DEFAULT", name: "Cash in Hand (Main)", groupCode: "CASH_IN_HAND", nature: "ASSET" },
];

export interface JournalLineInput {
  accountId: string;
  accountName?: string;
  partyId?: string | null;
  debit: number;
  credit: number;
  narration?: string;
}

export interface PostJournalInput {
  tenantId: string;
  companyId: string;
  financialYearId?: string;
  voucherNo: string;
  voucherType: MargJournalTransactionType;
  voucherDate: Date;
  sourceDocId?: string | null;
  sourceDocType?: string;
  narration?: string;
  createdById: string;
  approvedById?: string;
  idempotencyKey?: string;
  lines: JournalLineInput[];
}

export class MargAccountingService {
  static async seedCompanyChartOfAccounts(
    conn: Connection,
    tenantId: string,
    companyId: string,
    session?: ClientSession
  ) {
    const Group = getMargAccountGroupModel(conn);
    const Account = getMargAccountModel(conn);
    const tObj = new Types.ObjectId(tenantId);
    const cObj = new Types.ObjectId(companyId);

    const groupMap = new Map<string, Types.ObjectId>();
    for (const g of DEFAULT_GROUPS) {
      const doc = await Group.findOneAndUpdate(
        { tenantId: tObj, companyId: cObj, code: g.code },
        {
          $setOnInsert: {
            tenantId: tObj,
            companyId: cObj,
            code: g.code,
            name: g.name,
            nature: g.nature,
            isSystem: true,
          },
        },
        { upsert: true, returnDocument: "after", session }
      );
      groupMap.set(g.code, doc._id);
    }

    for (const acc of DEFAULT_SYSTEM_ACCOUNTS) {
      const groupId = groupMap.get(acc.groupCode);
      if (!groupId) continue;
      await Account.findOneAndUpdate(
        { tenantId: tObj, companyId: cObj, code: acc.code },
        {
          $setOnInsert: {
            tenantId: tObj,
            companyId: cObj,
            groupId,
            code: acc.code,
            name: acc.name,
            nature: acc.nature,
            isSystem: true,
            isActive: true,
          },
        },
        { upsert: true, returnDocument: "after", session }
      );
    }

    return { groupsCount: groupMap.size };
  }

  static async ensureAccountForLedger(
    conn: Connection,
    ledger: Pick<IMargLedger, "_id" | "tenantId" | "companyId" | "name" | "group" | "openingBalance" | "openingType">,
    session?: ClientSession
  ) {
    if (!ledger.companyId) return null;
    const companyId = String(ledger.companyId);
    const tenantId = String(ledger.tenantId);

    await this.seedCompanyChartOfAccounts(conn, tenantId, companyId, session);

    const Group = getMargAccountGroupModel(conn);
    const Account = getMargAccountModel(conn);
    const isDebtor = ledger.group === "SUNDRY_DEBTOR";
    const groupCode = isDebtor ? "SUNDRY_DEBTORS" : "SUNDRY_CREDITORS";
    const group = await Group.findOne({ tenantId, companyId, code: groupCode }).session(session ?? null);
    if (!group) throw new Error(`Account group ${groupCode} missing`);

    const code = `LDG_${String(ledger._id).slice(-8).toUpperCase()}`;
    return Account.findOneAndUpdate(
      { tenantId, companyId, ledgerId: ledger._id },
      {
        $setOnInsert: {
          tenantId: ledger.tenantId,
          companyId: ledger.companyId,
          groupId: group._id,
          code,
          nature: isDebtor ? "ASSET" : "LIABILITY",
          ledgerId: ledger._id,
          isSystem: false,
          isActive: true,
        },
        $set: {
          name: ledger.name,
          openingBalance: ledger.openingBalance || 0,
          openingType: ledger.openingType || "DR",
        },
      },
      { upsert: true, returnDocument: "after", session }
    );
  }

  static async ensureAccountForCashBank(
    conn: Connection,
    cashBank: Pick<IMargCashBank, "_id" | "tenantId" | "companyId" | "name" | "kind" | "openingBalance">,
    session?: ClientSession
  ) {
    if (!cashBank.companyId) return null;
    const companyId = String(cashBank.companyId);
    const tenantId = String(cashBank.tenantId);

    await this.seedCompanyChartOfAccounts(conn, tenantId, companyId, session);

    const Group = getMargAccountGroupModel(conn);
    const Account = getMargAccountModel(conn);
    const groupCode = cashBank.kind === "BANK" ? "BANK_ACCOUNTS" : "CASH_IN_HAND";
    const group = await Group.findOne({ tenantId, companyId, code: groupCode }).session(session ?? null);
    if (!group) throw new Error(`Account group ${groupCode} missing`);

    const code = `CB_${String(cashBank._id).slice(-8).toUpperCase()}`;
    return Account.findOneAndUpdate(
      { tenantId, companyId, cashBankId: cashBank._id },
      {
        $setOnInsert: {
          tenantId: cashBank.tenantId,
          companyId: cashBank.companyId,
          groupId: group._id,
          code,
          nature: "ASSET",
          cashBankId: cashBank._id,
          isSystem: false,
          isActive: true,
        },
        $set: {
          name: cashBank.name,
          openingBalance: cashBank.openingBalance || 0,
          openingType: "DR",
        },
      },
      { upsert: true, returnDocument: "after", session }
    );
  }

  static validateBalancedLines(lines: JournalLineInput[]): { debitTotal: number; creditTotal: number } {
    if (!Array.isArray(lines) || lines.length < 2) {
      throw new Error("A journal entry requires at least 2 lines.");
    }

    let debitPaise = 0;
    let creditPaise = 0;

    for (const line of lines) {
      const d = toPaise(Number(line.debit || 0));
      const c = toPaise(Number(line.credit || 0));
      if (d < 0 || c < 0) {
        throw new Error("Debit and credit amounts must be non-negative.");
      }
      if (d === 0 && c === 0) {
        throw new Error("Journal line cannot have both zero debit and zero credit.");
      }
      if (d > 0 && c > 0) {
        throw new Error("Journal line cannot have both debit and credit populated.");
      }
      debitPaise += d;
      creditPaise += c;
    }

    if (debitPaise <= 0 || debitPaise !== creditPaise) {
      throw new Error(
        `Unbalanced journal entry: Debit (${fromPaise(debitPaise)}) != Credit (${fromPaise(creditPaise)}).`
      );
    }

    return {
      debitTotal: fromPaise(debitPaise),
      creditTotal: fromPaise(creditPaise),
    };
  }

  static async postJournal(conn: Connection, input: PostJournalInput, session?: ClientSession) {
    const Journal = getMargJournalModel(conn);
    const JournalLine = getMargJournalLineModel(conn);
    const Account = getMargAccountModel(conn);

    if (input.idempotencyKey) {
      const existing = await Journal.findOne({
        tenantId: input.tenantId,
        companyId: input.companyId,
        idempotencyKey: input.idempotencyKey,
      })
        .session(session ?? null)
        .lean();
      if (existing) {
        const lines = await JournalLine.find({ journalId: existing._id }).session(session ?? null).lean();
        return { journal: existing, lines, idempotentHit: true };
      }
    }

    const fy = input.financialYearId
      ? await MargFinancialYearService.ensureActive(conn, input.tenantId, input.companyId, input.voucherDate, session)
      : await MargFinancialYearService.ensureActive(conn, input.tenantId, input.companyId, input.voucherDate, session);

    MargFinancialYearService.assertPeriodOpen(fy);

    const { debitTotal, creditTotal } = this.validateBalancedLines(input.lines);

    const accountIds = [...new Set(input.lines.map((l) => l.accountId))];
    const accounts = await Account.find({
      _id: { $in: accountIds },
      tenantId: input.tenantId,
      companyId: input.companyId,
    })
      .session(session ?? null)
      .lean();
    const accountMap = new Map(accounts.map((a) => [String(a._id), a]));

    for (const line of input.lines) {
      if (!accountMap.has(line.accountId)) {
        throw new Error(`Account ${line.accountId} not found in company Chart of Accounts.`);
      }
    }

    const [journal] = await Journal.create(
      [
        {
          tenantId: new Types.ObjectId(input.tenantId),
          companyId: new Types.ObjectId(input.companyId),
          financialYearId: fy._id,
          voucherNo: input.voucherNo,
          voucherType: input.voucherType,
          voucherDate: input.voucherDate,
          sourceDocId: input.sourceDocId ? new Types.ObjectId(input.sourceDocId) : null,
          sourceDocType: input.sourceDocType || "MANUAL",
          debitTotal,
          creditTotal,
          postingStatus: "POSTED",
          narration: input.narration || "",
          createdById: input.createdById,
          approvedById: input.approvedById || "",
          postedAt: new Date(),
          idempotencyKey: input.idempotencyKey,
        },
      ],
      { session }
    );

    const lineDocs = await JournalLine.create(
      input.lines.map((l) => ({
        tenantId: new Types.ObjectId(input.tenantId),
        companyId: new Types.ObjectId(input.companyId),
        journalId: journal._id,
        accountId: new Types.ObjectId(l.accountId),
        accountName: l.accountName || accountMap.get(l.accountId)?.name || "Account",
        partyId: l.partyId ? new Types.ObjectId(l.partyId) : null,
        debit: fromPaise(toPaise(Number(l.debit || 0))),
        credit: fromPaise(toPaise(Number(l.credit || 0))),
        narration: l.narration || input.narration || "",
      })),
      // ordered: insert one at a time; required for multi-document create() inside a transaction.
      { session, ordered: true }
    );

    return { journal, lines: lineDocs, idempotentHit: false };
  }

  static async reverseJournal(
    conn: Connection,
    params: {
      tenantId: string;
      companyId: string;
      journalId: string;
      reversedById: string;
      reason?: string;
      reversalDate?: Date;
      voucherNo: string;
    },
    session?: ClientSession
  ) {
    const Journal = getMargJournalModel(conn);
    const JournalLine = getMargJournalLineModel(conn);

    const original = await Journal.findOne({
      _id: params.journalId,
      tenantId: params.tenantId,
      companyId: params.companyId,
    }).session(session ?? null);

    if (!original) throw new Error("Journal not found");
    if (original.postingStatus === "REVERSED") {
      throw new Error(`Journal ${original.voucherNo} is already reversed.`);
    }

    const originalLines = await JournalLine.find({ journalId: original._id })
      .session(session ?? null)
      .lean();

    const reversalDate = params.reversalDate || new Date();
    const fy = await MargFinancialYearService.ensureActive(
      conn,
      params.tenantId,
      params.companyId,
      reversalDate,
      session
    );
    MargFinancialYearService.assertPeriodOpen(fy);

    const [reversal] = await Journal.create(
      [
        {
          tenantId: original.tenantId,
          companyId: original.companyId,
          financialYearId: fy._id,
          voucherNo: params.voucherNo,
          voucherType: original.voucherType,
          voucherDate: reversalDate,
          sourceDocId: original.sourceDocId,
          sourceDocType: `${original.sourceDocType}_REVERSAL`,
          debitTotal: original.creditTotal,
          creditTotal: original.debitTotal,
          postingStatus: "POSTED",
          narration: `Reversal of ${original.voucherNo}${params.reason ? `: ${params.reason}` : ""}`,
          createdById: params.reversedById,
          postedAt: new Date(),
          reversalOfJournalId: original._id,
        },
      ],
      { session }
    );

    const reversalLines = await JournalLine.create(
      originalLines.map((l) => ({
        tenantId: l.tenantId,
        companyId: l.companyId,
        journalId: reversal._id,
        accountId: l.accountId,
        accountName: l.accountName,
        partyId: l.partyId ?? null,
        debit: l.credit,
        credit: l.debit,
        narration: `Reversal: ${l.narration}`,
      })),
      { session, ordered: true }
    );

    original.postingStatus = "REVERSED";
    original.reversedByJournalId = reversal._id;
    await original.save({ session });

    return { original, reversal, reversalLines };
  }
}
