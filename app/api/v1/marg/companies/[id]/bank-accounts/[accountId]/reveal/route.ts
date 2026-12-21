import { NextResponse, type NextRequest } from "next/server";
import { Types } from "mongoose";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyBankAccountModel } from "@/models/MargErp";
import { decryptAccountNumber } from "@/lib/company/bank-crypto";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string; accountId: string }> }
) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const { id, accountId } = await context.params;
  if (!Types.ObjectId.isValid(id) || !Types.ObjectId.isValid(accountId)) {
    return NextResponse.json({ error: "Invalid company or bank account id" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const doc = await getMargCompanyBankAccountModel(conn)
    .findOne({
      _id: accountId,
      companyId: id,
      tenantId: guard.user.tenantId,
      isActive: true,
    })
    .select("accountNumberEncrypted")
    .lean();

  if (!doc) {
    return NextResponse.json({ error: "Bank account not found" }, { status: 404 });
  }

  try {
    const accountNumber = decryptAccountNumber(doc.accountNumberEncrypted);
    return NextResponse.json(
      { accountNumber },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Unable to decrypt bank account number" }, { status: 500 });
  }
}
