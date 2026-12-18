import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpBomModel, getErpWorkOrderModel } from "@/models/ErpSuite";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  const Bom = getErpBomModel(conn);
  const Wo = getErpWorkOrderModel(conn);

  const [boms, workOrders] = await Promise.all([
    Bom.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    Wo.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
  ]);

  return NextResponse.json({ boms, workOrders });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();

  if (body.type === "BOM") {
    const Bom = getErpBomModel(conn);
    const comps = Array.isArray(body.components) ? body.components : [];
    const baseCost = comps.reduce((s: number, c: { qty: number; rate: number }) => s + (c.qty || 1) * (c.rate || 0), 0);
    const scrapPct = Number(body.scrapPct || 0);
    const totalCost = Math.round(baseCost * (1 + scrapPct / 100));

    const bom = await Bom.create({
      tenantId: guard.user.tenantId,
      bomCode: body.bomCode || `BOM-${Date.now().toString().slice(-4)}`,
      finishedItem: body.finishedItem,
      version: body.version || "v1.0",
      components: comps,
      scrapPct,
      totalCost,
      isActive: true,
    });
    return NextResponse.json({ data: bom }, { status: 201 });
  }

  const Wo = getErpWorkOrderModel(conn);
  const count = await Wo.countDocuments({ tenantId: guard.user.tenantId });
  const wo = await Wo.create({
    tenantId: guard.user.tenantId,
    workOrderNo: `MFG-${1001 + count}`,
    kind: body.kind || "WORK_ORDER",
    bomCode: body.bomCode || "",
    itemToManufacture: body.itemToManufacture,
    workstation: body.workstation || "Assembly Line 1",
    qtyPlanned: Number(body.qtyPlanned || 1),
    qtyCompleted: Number(body.qtyCompleted || 0),
    downtimeMinutes: Number(body.downtimeMinutes || 0),
    subcontractor: body.subcontractor || "",
    status: "PLANNED",
  });

  return NextResponse.json({ data: wo }, { status: 201 });
}

export async function PATCH(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "update" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Wo = getErpWorkOrderModel(conn);
  const updated = await Wo.findOneAndUpdate(
    { _id: body.id, tenantId: guard.user.tenantId },
    { $set: { status: body.status, qtyCompleted: body.qtyCompleted } },
    { returnDocument: "after" }
  ).lean();

  return NextResponse.json({ data: updated });
}
