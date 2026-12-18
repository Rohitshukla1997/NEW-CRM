import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpAccountModel, getErpJournalEntryModel } from "@/models/ErpSuite";
import { ensureErpDefaults } from "@/lib/erp/defaults";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureErpDefaults(conn, guard.user.tenantId);

  const Account = getErpAccountModel(conn);
  const Journal = getErpJournalEntryModel(conn);

  const [accounts, entries] = await Promise.all([
    Account.find({ tenantId: guard.user.tenantId }).sort({ code: 1 }).lean(),
    Journal.find({ tenantId: guard.user.tenantId }).sort({ postingDate: -1 }).limit(150).lean(),
  ]);

  const sumByRoot = (root: string) =>
    accounts.filter((a) => a.rootType === root).reduce((s, a) => s + (a.balance || 0), 0);

  const income = sumByRoot("INCOME");
  const expense = sumByRoot("EXPENSE");
  const assets = sumByRoot("ASSET");
  const liabilities = sumByRoot("LIABILITY");
  const equity = sumByRoot("EQUITY");

  return NextResponse.json({
    accounts,
    entries,
    reports: {
      profitAndLoss: { income, expense, netProfit: income - expense },
      balanceSheet: { assets, liabilities, equity },
      trialBalance: {
        totalDebit: entries.reduce((s, e) => s + (e.debit || 0), 0),
        totalCredit: entries.reduce((s, e) => s + (e.credit || 0), 0),
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Account = getErpAccountModel(conn);
  const Journal = getErpJournalEntryModel(conn);

  if (body.kind === "ACCOUNT") {
    const acc = await Account.create({
      tenantId: guard.user.tenantId,
      code: body.code,
      name: body.name,
      rootType: body.rootType || "ASSET",
      company: body.company || "NovaCorp HQ",
      costCenter: body.costCenter || "Main - HQ",
      currency: body.currency || "INR",
      balance: Number(body.balance || 0),
    });
    return NextResponse.json({ data: acc }, { status: 201 });
  }

  const count = await Journal.countDocuments({ tenantId: guard.user.tenantId });
  const entry = await Journal.create({
    tenantId: guard.user.tenantId,
    entryNumber: `ACC-${1001 + count}`,
    docType: body.docType || "JOURNAL",
    company: body.company || "NovaCorp HQ",
    party: body.party || "",
    accountName: body.accountName || "Cash & Bank",
    debit: Number(body.debit || 0),
    credit: Number(body.credit || 0),
    currency: body.currency || "INR",
    taxRegion: body.taxRegion || "NONE",
    taxAmount: Number(body.taxAmount || 0),
    status: body.status || "POSTED",
  });

  return NextResponse.json({ data: entry }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Journal = getErpJournalEntryModel(conn);

  const updated = await Journal.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { reconciled: body.reconciled, status: body.status } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
