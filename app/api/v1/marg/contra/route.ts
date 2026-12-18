import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCashBankModel, getMargContraModel } from "@/models/MargErp";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const data = await getMargContraModel(conn).find({ tenantId: guard.user.tenantId }).sort({ contraDate: -1, createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  if (body.fromAccountId === body.toAccountId) {
    return NextResponse.json({ error: "Source and destination accounts must be different" }, { status: 400 });
  }

  const conn = await getCoreConnection();
  const Contra = getMargContraModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const count = await Contra.countDocuments({ tenantId: guard.user.tenantId });
  const amount = Number(body.amount || 0);

  const created = await Contra.create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    contraNo: body.contraNo || `CNT-${1001 + count}`,
    contraDate: body.contraDate ? new Date(body.contraDate) : new Date(),
    fromAccountId: body.fromAccountId,
    fromAccountName: body.fromAccountName,
    toAccountId: body.toAccountId,
    toAccountName: body.toAccountName,
    amount,
    referenceNo: body.referenceNo || "",
    narration: body.narration || "",
  });

  await Promise.all([
    CashBank.updateOne({ _id: body.fromAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: -amount } }),
    CashBank.updateOne({ _id: body.toAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: amount } }),
  ]);

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Contra = getMargContraModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const existing = await Contra.findOne({ _id: body.id, tenantId: guard.user.tenantId });
  if (!existing) return NextResponse.json({ error: "Contra entry not found" }, { status: 404 });

  const oldAmt = existing.amount;
  const newAmt = body.amount !== undefined ? Number(body.amount) : oldAmt;
  const diff = newAmt - oldAmt;

  existing.amount = newAmt;
  if (body.narration !== undefined) existing.narration = body.narration;
  if (body.referenceNo !== undefined) existing.referenceNo = body.referenceNo;
  await existing.save();

  if (diff !== 0) {
    await Promise.all([
      CashBank.updateOne({ _id: existing.fromAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: -diff } }),
      CashBank.updateOne({ _id: existing.toAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: diff } }),
    ]);
  }

  return NextResponse.json({ data: existing });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  const Contra = getMargContraModel(conn);
  const CashBank = getMargCashBankModel(conn);

  const existing = await Contra.findOne({ _id: id, tenantId: guard.user.tenantId });
  if (existing) {
    await Promise.all([
      CashBank.updateOne({ _id: existing.fromAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: existing.amount } }),
      CashBank.updateOne({ _id: existing.toAccountId, tenantId: guard.user.tenantId }, { $inc: { currentBalance: -existing.amount } }),
    ]);
    await Contra.deleteOne({ _id: id, tenantId: guard.user.tenantId });
  }
  return NextResponse.json({ ok: true });
}
