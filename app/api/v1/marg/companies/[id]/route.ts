import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyBankAccountModel, getMargCompanyModel } from "@/models/MargErp";
import { maskAccountNumber } from "@/lib/company/profile";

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
  const Company = getMargCompanyModel(conn);
  const BankAccount = getMargCompanyBankAccountModel(conn);

  const company = await Company.findOne({ _id: id, tenantId: guard.user.tenantId }).lean();
  if (!company) {
    return NextResponse.json({ error: "Company not found" }, { status: 404 });
  }

  const [parentCompany, bankDocs] = await Promise.all([
    company.parentCompanyId
      ? Company.findOne({ _id: company.parentCompanyId, tenantId: guard.user.tenantId })
          .select("_id name abbreviation companyCode")
          .lean()
      : null,
    BankAccount.find({ tenantId: guard.user.tenantId, companyId: id, isActive: true })
      .sort({ isDefault: -1, createdAt: 1 })
      .select("-accountNumberEncrypted")
      .lean(),
  ]);

  const bankAccounts = bankDocs.map((acc) => ({
    ...acc,
    accountNumberMasked: maskAccountNumber(acc.accountNumberLast4),
  }));

  return NextResponse.json({ data: company, parentCompany, bankAccounts });
}
