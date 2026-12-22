import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyBankAccountModel, getMargCompanyModel } from "@/models/MargErp";
import {
  bankAccountInputSchema,
  bankAccountUpdateSchema,
  maskAccountNumber,
} from "@/lib/company/profile";
import { encryptAccountNumber, getAccountLast4 } from "@/lib/company/bank-crypto";
import { detachCashBankForCompanyAccount, syncCashBankFromCompanyAccount } from "@/lib/marg/cash-bank-sync";

function serializeBankAccount(doc: {
  _id: Types.ObjectId;
  companyId: Types.ObjectId;
  accountHolderName: string;
  bankName: string;
  accountNumberLast4: string;
  ifscCode: string;
  branchName: string;
  accountType: string;
  isDefault: boolean;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}) {
  return {
    _id: String(doc._id),
    companyId: String(doc.companyId),
    accountHolderName: doc.accountHolderName,
    bankName: doc.bankName,
    accountNumberLast4: doc.accountNumberLast4,
    accountNumberMasked: maskAccountNumber(doc.accountNumberLast4),
    ifscCode: doc.ifscCode,
    branchName: doc.branchName,
    accountType: doc.accountType,
    isDefault: doc.isDefault,
    isActive: doc.isActive,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid company id" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const company = await getMargCompanyModel(conn)
    .findOne({ _id: id, tenantId: guard.user.tenantId })
    .select("_id")
    .lean();
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const docs = await getMargCompanyBankAccountModel(conn)
    .find({ tenantId: guard.user.tenantId, companyId: id, isActive: true })
    .sort({ isDefault: -1, createdAt: 1 })
    .select("-accountNumberEncrypted")
    .lean();

  return NextResponse.json({ data: docs.map(serializeBankAccount) });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid company id" }, { status: 400 });
  }

  const body = await req.json();
  const parsed = bankAccountInputSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".") || "_root";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return NextResponse.json({ error: "Validation failed", fieldErrors }, { status: 400 });
  }

  if (
    parsed.data.confirmAccountNumber !== undefined &&
    parsed.data.confirmAccountNumber !== "" &&
    parsed.data.confirmAccountNumber !== parsed.data.accountNumber
  ) {
    return NextResponse.json(
      {
        error: "Account numbers do not match",
        fieldErrors: { confirmAccountNumber: "Account numbers do not match" },
      },
      { status: 400 }
    );
  }

  const conn = await getCoreConnection();
  const tenantId = guard.user.tenantId;
  const company = await getMargCompanyModel(conn).findOne({ _id: id, tenantId }).select("_id").lean();
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const BankAccount = getMargCompanyBankAccountModel(conn);
  const existingCount = await BankAccount.countDocuments({ tenantId, companyId: id, isActive: true });
  const makeDefault = existingCount === 0 ? true : Boolean(parsed.data.isDefault);

  if (makeDefault) {
    await BankAccount.updateMany(
      { tenantId, companyId: id, isDefault: true },
      { $set: { isDefault: false } }
    );
  }

  const last4 = getAccountLast4(parsed.data.accountNumber);
  const created = await BankAccount.create({
    tenantId,
    companyId: new Types.ObjectId(id),
    accountHolderName: parsed.data.accountHolderName,
    bankName: parsed.data.bankName,
    accountNumberEncrypted: encryptAccountNumber(parsed.data.accountNumber),
    accountNumberLast4: last4,
    ifscCode: parsed.data.ifscCode,
    branchName: parsed.data.branchName || "",
    accountType: parsed.data.accountType,
    isDefault: makeDefault,
    isActive: true,
  });
  await syncCashBankFromCompanyAccount(conn, created);

  return NextResponse.json({ data: serializeBankAccount(created) }, { status: 201 });
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  if (!Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Invalid company id" }, { status: 400 });
  }

  const body = await req.json();
  const parsed = bankAccountUpdateSchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.map(String).join(".") || "_root";
      if (!fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return NextResponse.json({ error: "Validation failed", fieldErrors }, { status: 400 });
  }

  if (!Types.ObjectId.isValid(parsed.data.accountId)) {
    return NextResponse.json({ error: "Invalid bank account id" }, { status: 400 });
  }

  if (parsed.data.accountNumber) {
    if (
      parsed.data.confirmAccountNumber !== undefined &&
      parsed.data.confirmAccountNumber !== parsed.data.accountNumber
    ) {
      return NextResponse.json(
        {
          error: "Account numbers do not match",
          fieldErrors: { confirmAccountNumber: "Account numbers do not match" },
        },
        { status: 400 }
      );
    }
  }

  const conn = await getCoreConnection();
  const tenantId = guard.user.tenantId;
  const BankAccount = getMargCompanyBankAccountModel(conn);

  const existing = await BankAccount.findOne({
    _id: parsed.data.accountId,
    tenantId,
    companyId: id,
    isActive: true,
  });
  if (!existing) {
    return NextResponse.json({ error: "Bank account not found" }, { status: 404 });
  }

  const updateSet: Record<string, unknown> = {};
  if (parsed.data.accountHolderName !== undefined) updateSet.accountHolderName = parsed.data.accountHolderName;
  if (parsed.data.bankName !== undefined) updateSet.bankName = parsed.data.bankName;
  if (parsed.data.ifscCode !== undefined) updateSet.ifscCode = parsed.data.ifscCode;
  if (parsed.data.branchName !== undefined) updateSet.branchName = parsed.data.branchName;
  if (parsed.data.accountType !== undefined) updateSet.accountType = parsed.data.accountType;
  if (parsed.data.accountNumber) {
    updateSet.accountNumberEncrypted = encryptAccountNumber(parsed.data.accountNumber);
    updateSet.accountNumberLast4 = getAccountLast4(parsed.data.accountNumber);
  }
  if (parsed.data.isDefault === true) {
    await BankAccount.updateMany(
      { tenantId, companyId: id, _id: { $ne: existing._id }, isDefault: true },
      { $set: { isDefault: false } }
    );
    updateSet.isDefault = true;
  }

  const updated = await BankAccount.findOneAndUpdate(
    { _id: existing._id, tenantId, companyId: id },
    { $set: updateSet },
    { returnDocument: "after" }
  )
    .select("-accountNumberEncrypted")
    .lean();

  if (!updated) {
    return NextResponse.json({ error: "Bank account not found" }, { status: 404 });
  }
  await syncCashBankFromCompanyAccount(conn, updated, existing);

  return NextResponse.json({ data: serializeBankAccount(updated) });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const { id } = await context.params;
  const accountId = req.nextUrl.searchParams.get("accountId");
  if (!Types.ObjectId.isValid(id) || !accountId || !Types.ObjectId.isValid(accountId)) {
    return NextResponse.json({ error: "Valid company id and accountId are required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const tenantId = guard.user.tenantId;
  const BankAccount = getMargCompanyBankAccountModel(conn);

  const deleted = await BankAccount.findOneAndDelete({
    _id: accountId,
    tenantId,
    companyId: id,
  }).lean();

  if (!deleted) {
    return NextResponse.json({ error: "Bank account not found" }, { status: 404 });
  }
  await detachCashBankForCompanyAccount(conn, tenantId, deleted._id);

  if (deleted.isDefault) {
    const next = await BankAccount.findOne({ tenantId, companyId: id, isActive: true }).sort({ createdAt: 1 });
    if (next) {
      next.isDefault = true;
      await next.save();
    }
  }

  return NextResponse.json({ ok: true });
}
