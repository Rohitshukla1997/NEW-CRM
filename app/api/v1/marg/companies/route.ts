import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { syncCashBankFromCompanyAccount } from "@/lib/marg/cash-bank-sync";
import {
  getMargBillModel,
  getMargCashBankModel,
  getMargCompanyBankAccountModel,
  getMargCompanyModel,
  getMargItemModel,
  getMargLedgerModel,
  getMargVoucherModel,
} from "@/models/MargErp";
import {
  bankAccountInputSchema,
  companyProfileSchema,
  formatStructuredAddress,
  getCurrentFinancialYear,
  maskAccountNumber,
  suggestAbbreviation,
} from "@/lib/company/profile";
import { encryptAccountNumber, getAccountLast4 } from "@/lib/company/bank-crypto";

function parseOptionalDate(value?: string | null): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeWebsite(value?: string): string {
  const v = (value || "").trim();
  if (!v) return "";
  return v.startsWith("http://") || v.startsWith("https://") ? v : `https://${v}`;
}

async function validateParentCompany(
  conn: Awaited<ReturnType<typeof getCoreConnection>>,
  tenantId: string | Types.ObjectId,
  companyId: string | null,
  parentCompanyId?: string | null
): Promise<{ ok: true; parentObjectId: Types.ObjectId | null } | { ok: false; error: string }> {
  if (!parentCompanyId) return { ok: true, parentObjectId: null };
  if (!Types.ObjectId.isValid(parentCompanyId)) {
    return { ok: false, error: "Invalid parent company selected" };
  }
  if (companyId && companyId === parentCompanyId) {
    return { ok: false, error: "A company cannot be its own parent" };
  }
  const Company = getMargCompanyModel(conn);
  const parent = await Company.findOne({ _id: parentCompanyId, tenantId }).select("_id parentCompanyId").lean();
  if (!parent) {
    return { ok: false, error: "Selected parent company was not found" };
  }
  if (companyId) {
    const visited = new Set<string>([companyId]);
    let cursor: string | null = parent.parentCompanyId ? String(parent.parentCompanyId) : null;
    let depth = 0;
    while (cursor && depth < 50) {
      if (visited.has(cursor)) {
        return { ok: false, error: "Circular parent company relationship is not allowed" };
      }
      visited.add(cursor);
      const nextDoc = await Company.findOne({ _id: cursor, tenantId }).select("parentCompanyId").lean();
      cursor = nextDoc?.parentCompanyId ? String(nextDoc.parentCompanyId) : null;
      depth += 1;
    }
  }
  return { ok: true, parentObjectId: new Types.ObjectId(parentCompanyId) };
}

function extractFieldErrors(issues: { path: PropertyKey[]; message: string }[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path.map(String).join(".") || "_root";
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const data = await Company.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const parsed = companyProfileSchema.safeParse({
    ...body,
    abbreviation: body.abbreviation || suggestAbbreviation(body.name || ""),
    defaultCurrency: body.defaultCurrency || body.currency || "INR",
  });
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", fieldErrors: extractFieldErrors(parsed.error.issues) },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const tenantId = guard.user.tenantId;

  const abbreviation = (input.abbreviation || suggestAbbreviation(input.name)).toUpperCase();
  if (abbreviation) {
    const dup = await Company.findOne({ tenantId, abbreviation }).select("_id").lean();
    if (dup) {
      return NextResponse.json(
        {
          error: `Abbreviation "${abbreviation}" is already used by another company`,
          fieldErrors: { abbreviation: "Abbreviation must be unique" },
        },
        { status: 409 }
      );
    }
  }

  const parentCheck = await validateParentCompany(conn, tenantId, null, input.parentCompanyId);
  if (!parentCheck.ok) {
    return NextResponse.json(
      { error: parentCheck.error, fieldErrors: { parentCompanyId: parentCheck.error } },
      { status: 400 }
    );
  }

  const count = await Company.countDocuments({ tenantId });
  const structuredAddress = input.structuredAddress
    ? {
        line1: input.structuredAddress.line1 || "",
        line2: input.structuredAddress.line2 || "",
        city: input.structuredAddress.city || "",
        district: input.structuredAddress.district || "",
        state: input.structuredAddress.state || input.state || "",
        stateCode: input.structuredAddress.stateCode || "",
        postalCode: input.structuredAddress.postalCode || "",
        country: input.structuredAddress.country || input.country || "India",
      }
    : {
        line1: "",
        line2: "",
        city: "",
        district: "",
        state: input.state || "",
        stateCode: "",
        postalCode: "",
        country: input.country || "India",
      };

  const formattedAddress = input.address?.trim() || formatStructuredAddress(structuredAddress);
  const resolvedState = structuredAddress.state || input.state || "";
  const resolvedCurrency = (input.defaultCurrency || input.currency || "INR").toUpperCase();

  const gstRegistrations = input.gstin
    ? [
        {
          gstin: input.gstin,
          state: resolvedState,
          stateCode: structuredAddress.stateCode || input.gstin.slice(0, 2),
          legalName: input.name,
          isDefault: true,
        },
      ]
    : [];

  const created = await Company.create({
    tenantId,
    companyCode: input.companyCode || abbreviation || `CMP-${101 + count}`,
    name: input.name,
    abbreviation,
    parentCompanyId: parentCheck.parentObjectId,
    country: input.country || "India",
    defaultCurrency: resolvedCurrency,
    currency: resolvedCurrency,
    companyLogo: input.companyLogo || "",
    description: input.description || "",
    gstin: input.gstin || "",
    pan: input.pan || "",
    defaultGstRate: input.defaultGstRate ?? 18,
    gstCategory: input.gstCategory || "UNREGISTERED",
    dateOfEstablishment: parseOptionalDate(input.dateOfEstablishment),
    dateOfIncorporation: parseOptionalDate(input.dateOfIncorporation),
    registrationDetails: input.registrationDetails || "",
    financialYear: input.financialYear || getCurrentFinancialYear(),
    state: resolvedState,
    address: formattedAddress,
    structuredAddress,
    phone: input.phone || "",
    email: input.email || "",
    fax: input.fax || "",
    website: normalizeWebsite(input.website),
    isDefault: Boolean(input.isDefault || count === 0),
    gstRegistrations,
  });

  // Optionally create initial bank accounts sent with the new company payload
  const createdBankAccounts: {
    _id: string;
    accountHolderName: string;
    bankName: string;
    accountNumberLast4: string;
    accountNumberMasked: string;
    ifscCode: string;
    branchName: string;
    accountType: string;
    isDefault: boolean;
    isActive: boolean;
  }[] = [];

  if (Array.isArray(body.bankAccounts) && body.bankAccounts.length > 0) {
    const BankAccount = getMargCompanyBankAccountModel(conn);
    const hasExplicitDefault = body.bankAccounts.some((acc: { isDefault?: boolean }) => Boolean(acc?.isDefault));
    let assignedDefault = false;

    for (let i = 0; i < body.bankAccounts.length; i += 1) {
      const rawAcc = body.bankAccounts[i];
      const accParsed = bankAccountInputSchema.safeParse(rawAcc);
      if (!accParsed.success) continue;
      if (rawAcc.confirmAccountNumber && rawAcc.confirmAccountNumber !== accParsed.data.accountNumber) {
        continue;
      }
      const makeDefault = hasExplicitDefault ? Boolean(accParsed.data.isDefault && !assignedDefault) : i === 0;
      if (makeDefault) assignedDefault = true;

      const last4 = getAccountLast4(accParsed.data.accountNumber);
      const doc = await BankAccount.create({
        tenantId,
        companyId: created._id,
        accountHolderName: accParsed.data.accountHolderName,
        bankName: accParsed.data.bankName,
        accountNumberEncrypted: encryptAccountNumber(accParsed.data.accountNumber),
        accountNumberLast4: last4,
        ifscCode: accParsed.data.ifscCode,
        branchName: accParsed.data.branchName || "",
        accountType: accParsed.data.accountType,
        isDefault: makeDefault,
        isActive: true,
      });
      await syncCashBankFromCompanyAccount(conn, doc);
      createdBankAccounts.push({
        _id: String(doc._id),
        accountHolderName: doc.accountHolderName,
        bankName: doc.bankName,
        accountNumberLast4: last4,
        accountNumberMasked: maskAccountNumber(last4),
        ifscCode: doc.ifscCode,
        branchName: doc.branchName,
        accountType: doc.accountType,
        isDefault: doc.isDefault,
        isActive: doc.isActive,
      });
    }
  }

  return NextResponse.json(
    { data: created, bankAccounts: createdBankAccounts },
    { status: 201 }
  );
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...rawUpdates } = body;
  if (!id || !Types.ObjectId.isValid(String(id))) {
    return NextResponse.json({ error: "Valid company id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const tenantId = guard.user.tenantId;

  const existing = await Company.findOne({ _id: id, tenantId }).lean();
  if (!existing) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const mergedForValidation = {
    name: rawUpdates.name ?? existing.name,
    abbreviation: rawUpdates.abbreviation ?? existing.abbreviation ?? "",
    companyCode: rawUpdates.companyCode ?? existing.companyCode,
    parentCompanyId:
      rawUpdates.parentCompanyId !== undefined
        ? rawUpdates.parentCompanyId || null
        : existing.parentCompanyId
          ? String(existing.parentCompanyId)
          : null,
    country: rawUpdates.country ?? existing.country ?? "India",
    defaultCurrency: rawUpdates.defaultCurrency ?? rawUpdates.currency ?? existing.defaultCurrency ?? existing.currency ?? "INR",
    currency: rawUpdates.currency ?? rawUpdates.defaultCurrency ?? existing.currency ?? "INR",
    companyLogo: rawUpdates.companyLogo !== undefined ? rawUpdates.companyLogo : existing.companyLogo ?? "",
    description: rawUpdates.description !== undefined ? rawUpdates.description : existing.description ?? "",
    gstCategory: rawUpdates.gstCategory ?? existing.gstCategory ?? "UNREGISTERED",
    gstin: rawUpdates.gstin !== undefined ? rawUpdates.gstin : existing.gstin ?? "",
    pan: rawUpdates.pan !== undefined ? rawUpdates.pan : existing.pan ?? "",
    defaultGstRate: rawUpdates.defaultGstRate !== undefined ? rawUpdates.defaultGstRate : existing.defaultGstRate ?? 18,
    dateOfEstablishment:
      rawUpdates.dateOfEstablishment !== undefined
        ? rawUpdates.dateOfEstablishment
        : existing.dateOfEstablishment
          ? new Date(existing.dateOfEstablishment).toISOString().slice(0, 10)
          : null,
    dateOfIncorporation:
      rawUpdates.dateOfIncorporation !== undefined
        ? rawUpdates.dateOfIncorporation
        : existing.dateOfIncorporation
          ? new Date(existing.dateOfIncorporation).toISOString().slice(0, 10)
          : null,
    registrationDetails:
      rawUpdates.registrationDetails !== undefined ? rawUpdates.registrationDetails : existing.registrationDetails ?? "",
    financialYear: rawUpdates.financialYear ?? existing.financialYear,
    phone: rawUpdates.phone !== undefined ? rawUpdates.phone : existing.phone ?? "",
    email: rawUpdates.email !== undefined ? rawUpdates.email : existing.email ?? "",
    fax: rawUpdates.fax !== undefined ? rawUpdates.fax : existing.fax ?? "",
    website: rawUpdates.website !== undefined ? rawUpdates.website : existing.website ?? "",
    state: rawUpdates.state !== undefined ? rawUpdates.state : existing.state ?? "",
    address: rawUpdates.address !== undefined ? rawUpdates.address : existing.address ?? "",
    structuredAddress: rawUpdates.structuredAddress ?? existing.structuredAddress,
  };

  const parsed = companyProfileSchema.safeParse(mergedForValidation);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Validation failed", fieldErrors: extractFieldErrors(parsed.error.issues) },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const abbreviation = (input.abbreviation || "").toUpperCase();
  if (abbreviation) {
    const dup = await Company.findOne({ tenantId, abbreviation, _id: { $ne: id } }).select("_id").lean();
    if (dup) {
      return NextResponse.json(
        {
          error: `Abbreviation "${abbreviation}" is already used by another company`,
          fieldErrors: { abbreviation: "Abbreviation must be unique" },
        },
        { status: 409 }
      );
    }
  }

  const parentCheck = await validateParentCompany(conn, tenantId, String(id), input.parentCompanyId);
  if (!parentCheck.ok) {
    return NextResponse.json(
      { error: parentCheck.error, fieldErrors: { parentCompanyId: parentCheck.error } },
      { status: 400 }
    );
  }

  const updateSet: Record<string, unknown> = {
    name: input.name,
    abbreviation,
    companyCode: input.companyCode || existing.companyCode,
    parentCompanyId: parentCheck.parentObjectId,
    country: input.country || "India",
    defaultCurrency: (input.defaultCurrency || "INR").toUpperCase(),
    currency: (input.defaultCurrency || input.currency || "INR").toUpperCase(),
    companyLogo: input.companyLogo || "",
    description: input.description || "",
    gstCategory: input.gstCategory,
    gstin: input.gstin || "",
    pan: input.pan || "",
    defaultGstRate: input.defaultGstRate ?? 18,
    dateOfEstablishment: parseOptionalDate(input.dateOfEstablishment),
    dateOfIncorporation: parseOptionalDate(input.dateOfIncorporation),
    registrationDetails: input.registrationDetails || "",
    financialYear: input.financialYear || existing.financialYear,
    phone: input.phone || "",
    email: input.email || "",
    fax: input.fax || "",
    website: normalizeWebsite(input.website),
  };

  if (rawUpdates.structuredAddress) {
    const addr = {
      line1: input.structuredAddress?.line1 || "",
      line2: input.structuredAddress?.line2 || "",
      city: input.structuredAddress?.city || "",
      district: input.structuredAddress?.district || "",
      state: input.structuredAddress?.state || "",
      stateCode: input.structuredAddress?.stateCode || "",
      postalCode: input.structuredAddress?.postalCode || "",
      country: input.structuredAddress?.country || input.country || "India",
    };
    updateSet.structuredAddress = addr;
    updateSet.state = addr.state || input.state || existing.state;
    const formatted = formatStructuredAddress(addr);
    updateSet.address = formatted || existing.address || "";
  } else {
    if (rawUpdates.state !== undefined) updateSet.state = input.state || "";
    if (rawUpdates.address !== undefined) updateSet.address = input.address || "";
  }

  // Preserve existing gstRegistrations without overwriting or deleting them
  if (input.gstin) {
    const existingRegs = Array.isArray(existing.gstRegistrations) ? [...existing.gstRegistrations] : [];
    const alreadyExists = existingRegs.some((r) => (r.gstin || "").toUpperCase() === input.gstin);
    if (!alreadyExists) {
      existingRegs.push({
        gstin: input.gstin,
        state: String(updateSet.state || existing.state || ""),
        stateCode: input.structuredAddress?.stateCode || input.gstin.slice(0, 2),
        legalName: input.name,
        isDefault: existingRegs.length === 0,
      });
      updateSet.gstRegistrations = existingRegs;
    }
  }

  const updated = await Company.findOneAndUpdate(
    { _id: id, tenantId },
    { $set: updateSet },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  if (!id || !Types.ObjectId.isValid(id)) {
    return NextResponse.json({ error: "Valid company id is required" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const tenantId = guard.user.tenantId;

  const [childCount, billCount, itemCount, ledgerCount, cashBankCount, voucherCount] = await Promise.all([
    getMargCompanyModel(conn).countDocuments({ tenantId, parentCompanyId: id }),
    getMargBillModel(conn).countDocuments({ tenantId, companyId: id }),
    getMargItemModel(conn).countDocuments({ tenantId, companyId: id }),
    getMargLedgerModel(conn).countDocuments({ tenantId, companyId: id }),
    getMargCashBankModel(conn).countDocuments({
      tenantId,
      companyId: id,
      $or: [{ companyBankAccountId: null }, { openingBalance: { $ne: 0 } }, { currentBalance: { $ne: 0 } }],
    }),
    getMargVoucherModel(conn).countDocuments({ tenantId, companyId: id }),
  ]);

  const reasons: string[] = [];
  if (childCount > 0) reasons.push(`${childCount} child compan${childCount === 1 ? "y" : "ies"}`);
  if (billCount > 0) reasons.push(`${billCount} bill${billCount === 1 ? "" : "s"}`);
  if (itemCount > 0) reasons.push(`${itemCount} item${itemCount === 1 ? "" : "s"}`);
  if (ledgerCount > 0) reasons.push(`${ledgerCount} ledger${ledgerCount === 1 ? "" : "s"}`);
  if (cashBankCount > 0) reasons.push(`${cashBankCount} cash/bank account${cashBankCount === 1 ? "" : "s"}`);
  if (voucherCount > 0) reasons.push(`${voucherCount} voucher${voucherCount === 1 ? "" : "s"}`);

  if (reasons.length > 0) {
    return NextResponse.json(
      { error: `Cannot delete company because it is referenced by ${reasons.join(", ")}.` },
      { status: 409 }
    );
  }

  await getMargCashBankModel(conn).deleteMany({ tenantId, companyId: id, companyBankAccountId: { $ne: null } });
  await getMargCompanyBankAccountModel(conn).deleteMany({ tenantId, companyId: id });
  await getMargCompanyModel(conn).deleteOne({ _id: id, tenantId });
  return NextResponse.json({ ok: true });
}
