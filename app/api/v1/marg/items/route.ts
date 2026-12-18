import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getMargItemModel } from "@/models/MargErp";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const data = await getMargItemModel(conn).find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ data });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Item = getMargItemModel(conn);
  const count = await Item.countDocuments({ tenantId: guard.user.tenantId });
  const opening = Number(body.openingStock || 0);

  const created = await Item.create({
    tenantId: guard.user.tenantId,
    companyId: body.companyId || null,
    code: body.code || `ITM-${1001 + count}`,
    name: body.name,
    hsnCode: body.hsnCode || "",
    unit: body.unit || "PCS",
    batchNo: body.batchNo || "",
    mrp: Number(body.mrp || 0),
    purchaseRate: Number(body.purchaseRate || 0),
    saleRate: Number(body.saleRate || 0),
    gstPct: Number(body.gstPct ?? 18),
    openingStock: opening,
    currentStock: body.currentStock !== undefined ? Number(body.currentStock) : opening,
  });
  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const { id, ...updates } = body;
  const conn = await getCoreConnection();
  const updated = await getMargItemModel(conn).findOneAndUpdate(
    { _id: id, tenantId: guard.user.tenantId },
    { $set: updates },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}

export async function DELETE(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "delete" });
  if (!guard.ok) return guard.response;

  const id = req.nextUrl.searchParams.get("id");
  const conn = await getCoreConnection();
  await getMargItemModel(conn).deleteOne({ _id: id, tenantId: guard.user.tenantId });
  return NextResponse.json({ ok: true });
}
