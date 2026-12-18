import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpStockEntryModel, getErpStockItemModel } from "@/models/ErpSuite";
import { ensureErpDefaults } from "@/lib/erp/defaults";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureErpDefaults(conn, guard.user.tenantId);

  const Item = getErpStockItemModel(conn);
  const Entry = getErpStockEntryModel(conn);

  const [items, entries] = await Promise.all([
    Item.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).lean(),
    Entry.find({ tenantId: guard.user.tenantId }).sort({ postingDate: -1 }).limit(100).lean(),
  ]);

  const reorderAlerts = items.filter((i) => i.qty <= i.reorderLevel);
  return NextResponse.json({ items, entries, reorderAlerts });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Item = getErpStockItemModel(conn);
  const Entry = getErpStockEntryModel(conn);

  if (body.kind === "ITEM") {
    const item = await Item.create({
      tenantId: guard.user.tenantId,
      sku: body.sku,
      name: body.name,
      barcode: body.barcode || body.sku,
      uom: body.uom || "Nos",
      warehouse: body.warehouse || "Main Warehouse",
      qty: Number(body.qty || 0),
      reorderLevel: Number(body.reorderLevel || 10),
      valuationRate: Number(body.valuationRate || 0),
      batchNo: body.batchNo || "",
      attributes: body.attributes || "",
    });
    return NextResponse.json({ data: item }, { status: 201 });
  }

  const count = await Entry.countDocuments({ tenantId: guard.user.tenantId });
  const qty = Number(body.qty || 0);
  const item = await Item.findOne({ tenantId: guard.user.tenantId, sku: body.itemSku });

  if (item) {
    if (body.entryType === "RECEIPT") item.qty += qty;
    else if (body.entryType === "ISSUE") item.qty = Math.max(0, item.qty - qty);
    else if (body.entryType === "RECONCILIATION") item.qty = qty;
    await item.save();
  }

  const entry = await Entry.create({
    tenantId: guard.user.tenantId,
    entryNumber: `STE-${1001 + count}`,
    entryType: body.entryType || "RECEIPT",
    itemSku: body.itemSku,
    itemName: item?.name || body.itemName || body.itemSku,
    sourceWarehouse: body.sourceWarehouse || "",
    targetWarehouse: body.targetWarehouse || "Main Warehouse",
    qty,
    valuationAmount: qty * (item?.valuationRate || 0),
  });

  return NextResponse.json({ data: entry }, { status: 201 });
}
