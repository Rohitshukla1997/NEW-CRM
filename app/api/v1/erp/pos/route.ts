import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import { guardApiRoute } from "@/lib/auth/policy";
import { getErpJournalEntryModel, getErpPosOrderModel, getErpStockItemModel } from "@/models/ErpSuite";
import { ensureErpDefaults } from "@/lib/erp/defaults";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "list" });
  if (!guard.ok) return guard.response;

  const conn = await getCoreConnection();
  await ensureErpDefaults(conn, guard.user.tenantId);

  const Pos = getErpPosOrderModel(conn);
  const Stock = getErpStockItemModel(conn);

  const [orders, items] = await Promise.all([
    Pos.find({ tenantId: guard.user.tenantId }).sort({ createdAt: -1 }).limit(100).lean(),
    Stock.find({ tenantId: guard.user.tenantId }).sort({ name: 1 }).lean(),
  ]);

  return NextResponse.json({ orders, items });
}

export async function POST(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "create" });
  if (!guard.ok) return guard.response;

  const body = await req.json();
  const conn = await getCoreConnection();
  const Pos = getErpPosOrderModel(conn);
  const Stock = getErpStockItemModel(conn);
  const Journal = getErpJournalEntryModel(conn);

  const items = Array.isArray(body.items) ? body.items : [];
  const isReturn = Boolean(body.isReturn);

  // Real-time Stock Sync
  for (const line of items) {
    const stockItem = await Stock.findOne({ tenantId: guard.user.tenantId, sku: line.sku });
    if (stockItem) {
      stockItem.qty = isReturn ? stockItem.qty + Number(line.qty) : Math.max(0, stockItem.qty - Number(line.qty));
      await stockItem.save();
    }
  }

  const count = await Pos.countDocuments({ tenantId: guard.user.tenantId });
  const receiptNo = `POS-${1001 + count}`;
  const grandTotal = Number(body.grandTotal || 0);

  const order = await Pos.create({
    tenantId: guard.user.tenantId,
    receiptNo,
    customerName: body.customerName || "Walk-in Customer",
    items,
    subtotal: Number(body.subtotal || 0),
    tax: Number(body.tax || 0),
    grandTotal,
    payments: Array.isArray(body.payments) ? body.payments : [{ mode: "CASH", amount: grandTotal }],
    isReturn,
    syncedToStock: true,
    syncedToGl: true,
  });

  // Real-time GL Sync
  const jCount = await Journal.countDocuments({ tenantId: guard.user.tenantId });
  await Journal.create({
    tenantId: guard.user.tenantId,
    entryNumber: `ACC-${1001 + jCount}`,
    docType: "SALES_INVOICE",
    company: "NovaCorp HQ",
    party: body.customerName || "Walk-in Customer",
    accountName: "Product & Service Revenue",
    debit: isReturn ? grandTotal : 0,
    credit: isReturn ? 0 : grandTotal,
    taxRegion: "INDIA_GST",
    taxAmount: Number(body.tax || 0),
    status: "PAID",
  });

  return NextResponse.json({ data: order }, { status: 201 });
}
