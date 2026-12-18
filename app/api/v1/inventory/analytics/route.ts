import { NextResponse, type NextRequest } from "next/server";
import { getCoreConnection } from "@/lib/db/mongoose";
import {
  getBranchExpenseModel,
  getInventoryProductModel,
  getProductDeliveryModel,
  getVendorBillModel,
} from "@/models/InventorySuite";
import { guardApiRoute } from "@/lib/auth/policy";
import {
  buildInventoryScopeFilter,
  requireMaxLevel,
  resolveInventoryScope,
} from "@/lib/inventory/scope";

export async function GET(req: NextRequest) {
  const guard = await guardApiRoute(req, { resourceType: "Inventory", action: "read" });
  if (!guard.ok) return guard.response;

  const denied = requireMaxLevel(guard.user, 4);
  if (denied) return denied;

  const conn = await getCoreConnection();
  const scope = await resolveInventoryScope(conn, guard.user);
  const filter = buildInventoryScopeFilter(scope);

  const [deliveries, expenses, vendorBills, products] = await Promise.all([
    getProductDeliveryModel(conn).find({ ...filter, deliveryStatus: { $ne: "Cancelled" } }).lean(),
    getBranchExpenseModel(conn).find(filter).lean(),
    getVendorBillModel(conn).find({ ...filter, billStatus: "ACTIVE" }).lean(),
    getInventoryProductModel(conn).find(filter).lean(),
  ]);

  let totalSales = 0;
  let collectionReceived = 0;
  let pendingPayments = 0;
  let totalCost = 0;

  const productStats = new Map<string, { productName: string; qtySold: number; revenue: number; profit: number }>();
  const clientStats = new Map<string, { clientName: string; orders: number; totalSpent: number; pendingDues: number }>();

  for (const d of deliveries) {
    totalSales += d.totalAmount;
    collectionReceived += d.paidAmount;
    pendingPayments += d.remainingAmount;

    const cKey = d.clientName || "Walk-in";
    const cEntry = clientStats.get(cKey) ?? { clientName: cKey, orders: 0, totalSpent: 0, pendingDues: 0 };
    cEntry.orders += 1;
    cEntry.totalSpent += d.totalAmount;
    cEntry.pendingDues += d.remainingAmount;
    clientStats.set(cKey, cEntry);

    for (const item of d.items) {
      const itemCost = (item.costPrice || 0) * item.quantity;
      totalCost += itemCost;
      const pKey = String(item.inventoryItemId || item.productName);
      const pEntry = productStats.get(pKey) ?? {
        productName: item.productName,
        qtySold: 0,
        revenue: 0,
        profit: 0,
      };
      pEntry.qtySold += item.quantity;
      pEntry.revenue += item.lineBase + item.lineGst;
      pEntry.profit += item.lineBase - itemCost;
      productStats.set(pKey, pEntry);
    }
  }

  const totalBranchExpenses = expenses.reduce((s, e) => s + e.totalAmount, 0);
  const totalVendorPayables = vendorBills.reduce((s, b) => s + b.remainingAmount, 0);
  const totalVendorPurchases = vendorBills.reduce((s, b) => s + b.totalAmount, 0);
  const grossProfit = totalSales - totalCost;
  const netProfit = grossProfit - totalBranchExpenses;
  const profitMargin = totalSales > 0 ? Number(((grossProfit / totalSales) * 100).toFixed(1)) : 0;

  return NextResponse.json({
    data: {
      kpiSummary: {
        totalSales,
        totalOrders: deliveries.length,
        collectionReceived,
        pendingPayments,
        totalProfit: grossProfit,
        netProfit,
        profitMargin,
        totalBranchExpenses,
        totalVendorPurchases,
        totalVendorPayables,
        totalInventoryValue: products.reduce((s, p) => s + p.quantity * p.costPrice, 0),
      },
      productAnalytics: Array.from(productStats.values()).sort((a, b) => b.revenue - a.revenue),
      topClients: Array.from(clientStats.values()).sort((a, b) => b.totalSpent - a.totalSpent).slice(0, 5),
      topDebtors: Array.from(clientStats.values())
        .filter((c) => c.pendingDues > 0)
        .sort((a, b) => b.pendingDues - a.pendingDues)
        .slice(0, 5),
    },
  });
}
