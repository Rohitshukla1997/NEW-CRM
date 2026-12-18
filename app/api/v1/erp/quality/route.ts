import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpQualityRecordModel } from "@/models/ErpSuite";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Quality = getErpQualityRecordModel(conn);
  const records = await Quality.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean();
  return NextResponse.json({ records });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Quality = getErpQualityRecordModel(conn);
  const count = await Quality.countDocuments({ tenantId: guard.user.tenantId });

  const rec = await Quality.create({
    tenantId: guard.user.tenantId,
    recordNo: `QA-${1001 + count}`,
    kind: body.kind || "INSPECTION",
    title: body.title,
    referenceType: body.referenceType || "GENERAL",
    referenceNo: body.referenceNo || "",
    inspectorName: body.inspectorName || guard.user.name,
    status: body.status || "OPEN",
    notes: body.notes || "",
  });

  return NextResponse.json({ data: rec }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Quality = getErpQualityRecordModel(conn);
  const updated = await Quality.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { status: body.status } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
