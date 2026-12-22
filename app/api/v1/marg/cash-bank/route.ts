import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCashBankModel, getMargCompanyBankAccountModel, getMargCompanyModel } from "@/models/MargErp";
import { bankAccountInputSchema, bankAccountUpdateSchema, maskAccountNumber } from "@/lib/company/profile";
import { encryptAccountNumber, getAccountLast4 } from "@/lib/company/bank-crypto";
import {
  cashBankHasActivity,
  companyAccountTypeFor,
  ensureCompanyCashBanks,
  maskedLedgerAccountNo,
  syncCashBankFromCompanyAccount,
} from "@/lib/marg/cash-bank-sync";

function firstIssue(error: { issues: { message: string }[] }) {
  return error.issues[0]?.message || "Invalid bank details";
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const companyId = req.nextUrl.searchParams.get("companyId");
  const query: Record<string, unknown> = { tenantId: guard.user.tenantId };
  if (companyId) {
    query.companyId = companyId;
    await ensureCompanyCashBanks(conn, guard.user.tenantId, companyId);
  }
  const rows = await getMargCashBankModel(conn).find(query).sort({ createdAt: -1 }).lean();

  // Attach the company-profile details of linked bank accounts (never the full number).
  const linkedIds = rows.flatMap((r) => (r.companyBankAccountId ? [r.companyBankAccountId] : []));
  const accounts = linkedIds.length
    ? await getMargCompanyBankAccountModel(conn)
        .find({ tenantId: guard.user.tenantId, _id: { $in: linkedIds } })
        .select("-accountNumberEncrypted")
        .lean()
    : [];
  const byId = new Map(accounts.map((a) => [String(a._id), a]));
  const data = rows.map((r) => {
    const acc = r.companyBankAccountId ? byId.get(String(r.companyBankAccountId)) : undefined;
    return {
      ...r,
      bankAccount: acc
        ? {
            _id: String(acc._id),
            companyId: String(acc.companyId),
            accountHolderName: acc.accountHolderName,
            bankName: acc.bankName,
            branchName: acc.branchName,
            accountNumberLast4: acc.accountNumberLast4,
            accountNumberMasked: maskAccountNumber(acc.accountNumberLast4),
            ifscCode: acc.ifscCode,
            accountType: acc.accountType,
            isDefault: acc.isDefault,
          }
        : null,
    };
  });
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const tenantId = guard.user.tenantId;
  const opening = Number(body.openingBalance || 0);
  const current = body.currentBalance !== undefined ? Number(body.currentBalance) : opening;
  const conn = await getCoreConnection();
  const CashBank = getMargCashBankModel(conn);

  // A bank ledger for a company is also a bank account on that company's profile.
  if (body.kind === "BANK" && body.companyId && Types.ObjectId.isValid(body.companyId)) {
    const company = await getMargCompanyModel(conn)
      .findOne({ _id: body.companyId, tenantId })
      .select("_id name")
      .lean();
    if (!company) return NextResponse.json({ error: "Company not found" }, { status: 404 });

    const parsed = bankAccountInputSchema.safeParse({
      accountHolderName: body.accountHolderName || company.name,
      bankName: body.bankName,
      accountNumber: body.accountNo,
      ifscCode: body.ifsc,
      branchName: body.branchName || "",
      accountType: body.bankAccountType || companyAccountTypeFor(body.accountType),
    });
    if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });

    const BankAccount = getMargCompanyBankAccountModel(conn);
    const existingCount = await BankAccount.countDocuments({ tenantId, companyId: company._id, isActive: true });
    const account = await BankAccount.create({
      tenantId,
      companyId: company._id,
      accountHolderName: parsed.data.accountHolderName,
      bankName: parsed.data.bankName,
      accountNumberEncrypted: encryptAccountNumber(parsed.data.accountNumber),
      accountNumberLast4: getAccountLast4(parsed.data.accountNumber),
      ifscCode: parsed.data.ifscCode,
      branchName: parsed.data.branchName,
      accountType: parsed.data.accountType,
      isDefault: existingCount === 0,
      isActive: true,
    });
    const ledger = await syncCashBankFromCompanyAccount(conn, account);
    ledger.set({
      ...(body.name ? { name: body.name } : {}),
      openingBalance: opening,
      currentBalance: current,
    });
    await ledger.save();
    return NextResponse.json({ data: ledger }, { status: 201 });
  }

  const created = await CashBank.create({
    tenantId,
    companyId: body.companyId || null,
    name: body.name,
    kind: body.kind || "CASH",
    bankName: body.bankName || "",
    accountNo: body.accountNo || "",
    ifsc: body.ifsc || "",
    openingBalance: opening,
    currentBalance: current,
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...updates } = body;
  delete updates.companyBankAccountId;
  delete updates.tenantId;
  const tenantId = guard.user.tenantId;
  const conn = await getCoreConnection();
  const CashBank = getMargCashBankModel(conn);

  const ledger = await CashBank.findOne({ _id: id, tenantId }).lean();
  if (!ledger) return NextResponse.json({ error: "Account not found" }, { status: 404 });

  if (ledger.companyBankAccountId) {
    // Bank details belong to the company profile: write them there, then mirror back.
    const BankAccount = getMargCompanyBankAccountModel(conn);
    const existing = await BankAccount.findOne({ _id: ledger.companyBankAccountId, tenantId });
    if (existing) {
      const accountNo = typeof updates.accountNo === "string" ? updates.accountNo.trim() : "";
      const numberChanged = accountNo !== "" && accountNo !== maskedLedgerAccountNo(existing.accountNumberLast4);
      const parsed = bankAccountUpdateSchema.safeParse({
        accountId: String(existing._id),
        ...(updates.bankName !== undefined ? { bankName: updates.bankName } : {}),
        ...(updates.ifsc !== undefined ? { ifscCode: updates.ifsc } : {}),
        ...(numberChanged ? { accountNumber: accountNo } : {}),
        ...(updates.accountHolderName ? { accountHolderName: updates.accountHolderName } : {}),
        ...(updates.branchName !== undefined ? { branchName: updates.branchName } : {}),
        ...(updates.bankAccountType ? { accountType: updates.bankAccountType } : {}),
      });
      if (!parsed.success) return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });

      const previous = { bankName: existing.bankName, accountNumberLast4: existing.accountNumberLast4 };
      if (parsed.data.bankName !== undefined) existing.bankName = parsed.data.bankName;
      if (parsed.data.ifscCode !== undefined) existing.ifscCode = parsed.data.ifscCode;
      if (parsed.data.accountHolderName !== undefined) existing.accountHolderName = parsed.data.accountHolderName;
      if (parsed.data.branchName !== undefined) existing.branchName = parsed.data.branchName;
      if (parsed.data.accountType !== undefined) existing.accountType = parsed.data.accountType;
      if (parsed.data.accountNumber) {
        existing.accountNumberEncrypted = encryptAccountNumber(parsed.data.accountNumber);
        existing.accountNumberLast4 = getAccountLast4(parsed.data.accountNumber);
      }
      await existing.save();
      await syncCashBankFromCompanyAccount(conn, existing, previous);
    }
    // The synced fields are now set; keep only ledger-owned fields from the request.
    for (const k of ["kind", "bankName", "accountNo", "ifsc", "companyId", "accountType"]) delete updates[k];
  }
  // Profile-only fields never go on the ledger itself.
  for (const k of ["accountHolderName", "branchName", "bankAccountType", "bankAccount"]) delete updates[k];

  const updated = await CashBank.findOneAndUpdate(
    { _id: id, tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const tenantId = guard.user.tenantId;
  const conn = await getCoreConnection();
  const CashBank = getMargCashBankModel(conn);
  const ledger = await CashBank.findOne({ _id: id, tenantId }).lean();
  if (!ledger) return NextResponse.json({ ok: true });

  if (ledger.companyBankAccountId) {
    if (await cashBankHasActivity(conn, tenantId, ledger._id)) {
      return NextResponse.json(
        { error: "This bank account has transactions and cannot be deleted." },
        { status: 409 }
      );
    }
    // Remove the profile bank account too, so it does not reappear on the next sync.
    const BankAccount = getMargCompanyBankAccountModel(conn);
    const deleted = await BankAccount.findOneAndDelete({ _id: ledger.companyBankAccountId, tenantId }).lean();
    if (deleted?.isDefault) {
      const next = await BankAccount.findOne({ tenantId, companyId: deleted.companyId, isActive: true }).sort({ createdAt: 1 });
      if (next) {
        next.isDefault = true;
        await next.save();
      }
    }
  }

  await CashBank.deleteOne({ _id: id, tenantId });
  return NextResponse.json({ ok: true });
}
