import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpAssetModel } from "@/models/ErpSuite";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Asset = getErpAssetModel(conn);
  const assets = await Asset.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ assets });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Asset = getErpAssetModel(conn);
  const count = await Asset.countDocuments({ tenantId: guard.user.tenantId });
  const cost = Number(body.purchaseCost || 0);

  const asset = await Asset.create({
    tenantId: guard.user.tenantId,
    assetCode: `AST-${1001 + count}`,
    name: body.name,
    category: body.category || "IT & Electronics",
    location: body.location || "HQ Floor 2",
    custodian: body.custodian || "Operations",
    purchaseCost: cost,
    currentValue: Number(body.currentValue || cost),
    depreciationMethod: body.depreciationMethod || "SLM",
    usefulLifeYears: Number(body.usefulLifeYears || 5),
    nextMaintenanceDate: body.nextMaintenanceDate || "",
    status: "ACTIVE",
  });

  return NextResponse.json({ data: asset }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Asset = getErpAssetModel(conn);

  if (body.action === "DEPRECIATE") {
    const asset = await Asset.findOne({ _id: body.id, tenantId: guard.user.tenantId });
    if (!asset) return NextResponse.json({ error: "Asset not found" }, { status: 404 });
    const annualDep =
      asset.depreciationMethod === "SLM"
        ? Math.round(asset.purchaseCost / Math.max(1, asset.usefulLifeYears))
        : Math.round(asset.currentValue * 0.2);
    asset.currentValue = Math.max(0, asset.currentValue - annualDep);
    await asset.save();
    return NextResponse.json({ data: asset });
  }

  const updated = await Asset.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { location: body.location, custodian: body.custodian, status: body.status } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
