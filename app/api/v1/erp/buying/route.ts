import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpProcurementDocModel, getErpSupplierModel } from "@/models/ErpSuite";
import { ensureErpDefaults } from "@/lib/erp/defaults";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "PurchaseOrder", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureErpDefaults(conn, guard.user.tenantId);

  const Doc = getErpProcurementDocModel(conn);
  const Supplier = getErpSupplierModel(conn);

  const [docs, suppliers] = await Promise.all([
    Doc.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).limit(150).lean(),
    Supplier.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
  ]);

  return NextResponse.json({ docs, suppliers });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "PurchaseOrder", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();

  if (body.kind === "SUPPLIER") {
    const Supplier = getErpSupplierModel(conn);
    const sup = await Supplier.create({
      tenantId: guard.user.tenantId,
      name: body.name,
      email: body.email || "",
      phone: body.phone || "",
      rating: Number(body.rating || 4.5),
      isApproved: body.isApproved !== false,
      onTimeRate: Number(body.onTimeRate || 95),
      outstandingPayable: Number(body.outstandingPayable || 0),
    });
    return NextResponse.json({ data: sup }, { status: 201 });
  }

  const Doc = getErpProcurementDocModel(conn);
  const count = await Doc.countDocuments({ tenantId: guard.user.tenantId });
  const qty = Number(body.qty || 1);
  const unitCost = Number(body.unitCost || 0);
  const freightCost = Number(body.freightCost || 0);

  const created = await Doc.create({
    tenantId: guard.user.tenantId,
    docNumber: `PO-${1001 + count}`,
    stage: body.stage || "PURCHASE_ORDER",
    supplierName: body.supplierName,
    itemName: body.itemName,
    qty,
    unitCost,
    freightCost,
    totalAmount: qty * unitCost + freightCost,
    status: "SUBMITTED",
  });

  return NextResponse.json({ data: created }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "PurchaseOrder", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Doc = getErpProcurementDocModel(conn);
  const updated = await Doc.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { stage: body.stage, status: body.status } },
    { returnDocument: "after" }
  ).lean();
  return NextResponse.json({ data: updated });
}
