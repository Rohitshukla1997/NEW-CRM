import { Types, type Connection } from "mongoose";
import {
  getMargCashBankModel,
  getMargCompanyBankAccountModel,
  getMargContraModel,
  getMargVoucherModel,
  type IMargCashBank,
  type IMargCompanyBankAccount,
  type MargCompanyBankAccountType,
} from "@/models/MargErp";

/**
 * Keeps Cash & Bank ledgers (MargCashBank, kind BANK) in step with the bank
 * accounts kept on the company profile (MargCompanyBankAccount).
 *
 * The company profile is the source of truth for bank details. Each active
 * company bank account has exactly one linked ledger (companyBankAccountId).
 * Balances live only on the ledger and are never touched by the sync.
 */

type CompanyBankFields = Pick<
  IMargCompanyBankAccount,
  "_id" | "tenantId" | "companyId" | "bankName" | "accountNumberLast4" | "ifscCode" | "accountType"
>;

export function cashBankAccountTypeFor(t: MargCompanyBankAccountType): NonNullable<IMargCashBank["accountType"]> {
  if (t === "SAVINGS") return "SAVINGS";
  if (t === "CASH_CREDIT" || t === "OVERDRAFT") return "CC_OD";
  return "CURRENT";
}

export function companyAccountTypeFor(t: IMargCashBank["accountType"]): MargCompanyBankAccountType {
  if (t === "SAVINGS") return "SAVINGS";
  if (t === "CC_OD") return "CASH_CREDIT";
  return "CURRENT";
}

/** Ledger-side account number: never the full number, which stays encrypted on the company profile. */
export function maskedLedgerAccountNo(last4: string): string {
  return last4 ? `XXXX${last4}` : "";
}

export function defaultLedgerName(bankName: string, last4: string): string {
  return last4 ? `${bankName} - ${last4}` : bankName;
}

/** Create or update the ledger that mirrors one company bank account. */
export async function syncCashBankFromCompanyAccount(
  conn: Connection,
  account: CompanyBankFields,
  previous?: Pick<IMargCompanyBankAccount, "bankName" | "accountNumberLast4"> | null
) {
  const CashBank = getMargCashBankModel(conn);
  const bankFields = {
    companyId: account.companyId,
    kind: "BANK" as const,
    bankName: account.bankName,
    accountNo: maskedLedgerAccountNo(account.accountNumberLast4),
    ifsc: account.ifscCode,
    accountType: cashBankAccountTypeFor(account.accountType),
  };
  const autoName = defaultLedgerName(account.bankName, account.accountNumberLast4);

  let ledger = await CashBank.findOne({ tenantId: account.tenantId, companyBankAccountId: account._id });

  // Adopt a matching ledger created before the link existed instead of duplicating it.
  if (!ledger) {
    ledger = await CashBank.findOne({
      tenantId: account.tenantId,
      companyId: account.companyId,
      kind: "BANK",
      companyBankAccountId: null,
      ifsc: { $regex: `^${account.ifscCode}$`, $options: "i" },
      accountNo: { $regex: `${account.accountNumberLast4}$` },
    });
  }

  if (!ledger) {
    return CashBank.create({
      tenantId: account.tenantId,
      companyBankAccountId: account._id,
      name: autoName,
      openingBalance: 0,
      currentBalance: 0,
      isActive: true,
      ...bankFields,
    });
  }

  // Follow bank name / number changes only while the ledger still carries the auto-generated name.
  const prevAutoName = previous ? defaultLedgerName(previous.bankName, previous.accountNumberLast4) : null;
  const rename = prevAutoName !== null && ledger.name === prevAutoName;
  ledger.set({
    companyBankAccountId: account._id,
    ...bankFields,
    ...(rename ? { name: autoName } : {}),
  });
  await ledger.save();
  return ledger;
}

export async function cashBankHasActivity(conn: Connection, tenantId: Types.ObjectId | string, ledgerId: Types.ObjectId) {
  const [vouchers, contras] = await Promise.all([
    getMargVoucherModel(conn).countDocuments({ tenantId, cashBankId: ledgerId }),
    getMargContraModel(conn).countDocuments({
      tenantId,
      $or: [{ fromAccountId: ledgerId }, { toAccountId: ledgerId }],
    }),
  ]);
  return vouchers + contras > 0;
}

/**
 * Called after a company bank account is deleted. The ledger is removed when it
 * was never used; otherwise it is kept (its history matters) but unlinked.
 */
export async function detachCashBankForCompanyAccount(
  conn: Connection,
  tenantId: Types.ObjectId | string,
  companyBankAccountId: Types.ObjectId | string
) {
  const CashBank = getMargCashBankModel(conn);
  const ledger = await CashBank.findOne({ tenantId, companyBankAccountId });
  if (!ledger) return;
  const used = (await cashBankHasActivity(conn, tenantId, ledger._id)) || ledger.currentBalance !== ledger.openingBalance || ledger.openingBalance !== 0;
  if (used) {
    ledger.companyBankAccountId = null;
    await ledger.save();
  } else {
    await ledger.deleteOne();
  }
}

/** Make sure every active company bank account has its ledger (backfills older data). */
export async function ensureCompanyCashBanks(conn: Connection, tenantId: Types.ObjectId | string, companyId: string) {
  if (!Types.ObjectId.isValid(companyId)) return;
  const [accounts, linked] = await Promise.all([
    getMargCompanyBankAccountModel(conn)
      .find({ tenantId, companyId, isActive: true })
      .select("_id tenantId companyId bankName accountNumberLast4 ifscCode accountType")
      .lean(),
    getMargCashBankModel(conn)
      .find({ tenantId, companyId, companyBankAccountId: { $ne: null } })
      .select("companyBankAccountId")
      .lean(),
  ]);
  const linkedIds = new Set(linked.map((l) => String(l.companyBankAccountId)));
  for (const acc of accounts) {
    if (!linkedIds.has(String(acc._id))) await syncCashBankFromCompanyAccount(conn, acc);
  }
}
