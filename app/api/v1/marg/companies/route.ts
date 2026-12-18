import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargCompanyModel } from "@/models/MargErp";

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
  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const count = await Company.countDocuments({ tenantId: guard.user.tenantId });

  const created = await Company.create({
    tenantId: guard.user.tenantId,
    companyCode: body.companyCode || `CMP-${101 + count}`,
    name: body.name,
    gstin: body.gstin || "",
    financialYear: body.financialYear || "2026-2027",
    state: body.state || "",
    address: body.address || "",
    phone: body.phone || "",
    email: body.email || "",
    currency: body.currency || "INR",
    isDefault: Boolean(body.isDefault || count === 0),
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...updates } = body;
  const conn = await getCoreConnection();
  const Company = getMargCompanyModel(conn);
  const updated = await Company.findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Ledger", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  await getMargCompanyModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
