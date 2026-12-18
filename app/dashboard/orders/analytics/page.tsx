"use client";

import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

interface AnalyticsResponse {
  data: {
    kpiSummary: {
      totalSales: number;
      totalOrders: number;
      collectionReceived: number;
      pendingPayments: number;
      totalProfit: number;
      profitMargin: number;
    };
    productAnalytics: Array<{ productName: string; qtySold: number; revenue: number; profit: number }>;
    topClients: Array<{ clientName: string; orders: number; totalSpent: number }>;
    topDebtors: Array<{ clientName: string; pendingDues: number }>;
  };
}

export default function ProductSalesAnalyticsPage() {
  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: ["inv-analytics"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/analytics");
      if (!res.ok) throw new Error("Access restricted to L0–L4");
      return res.json();
    },
  });

  const kpi = data?.data?.kpiSummary;
  const products = data?.data?.productAnalytics ?? [];
  const topClients = data?.data?.topClients ?? [];
  const topDebtors = data?.data?.topDebtors ?? [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[#2874f0]" />
            Product Sales Analytics (L0–L4)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Real-time revenue, collections, profit margins, top products, and debtors.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToCsv(
                "product-sales-analytics.csv",
                ["Product", "Qty Sold", "Revenue", "Profit"],
                products.map((p) => [p.productName, p.qtySold, p.revenue, p.profit])
              )
            }
          >
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToPdf(
                "Product Sales Analytics",
                "product-sales-analytics.pdf",
                ["Product", "Qty Sold", "Revenue", "Profit"],
                products.map((p) => [p.productName, p.qtySold, `Rs.${p.revenue}`, `Rs.${p.profit}`])
              )
            }
          >
            <FileText className="h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading analytics...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-slate-500">Total Sales</p>
              <p className="text-xl font-bold mt-1">₹{(kpi?.totalSales ?? 0).toFixed(0)}</p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-slate-500">Total Orders</p>
              <p className="text-xl font-bold mt-1">{kpi?.totalOrders ?? 0}</p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-emerald-600">Collected</p>
              <p className="text-xl font-bold mt-1">₹{(kpi?.collectionReceived ?? 0).toFixed(0)}</p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-rose-600">Pending Dues</p>
              <p className="text-xl font-bold mt-1">₹{(kpi?.pendingPayments ?? 0).toFixed(0)}</p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-blue-600">Gross Profit</p>
              <p className="text-xl font-bold mt-1">₹{(kpi?.totalProfit ?? 0).toFixed(0)}</p>
            </div>
            <div className="rounded-xl border bg-white p-4">
              <p className="text-xs text-slate-500">Margin</p>
              <p className="text-xl font-bold mt-1">{kpi?.profitMargin ?? 0}%</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="rounded-xl border bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Top Products</h3>
              {products.slice(0, 6).map((p) => (
                <div key={p.productName} className="flex justify-between text-xs border-b pb-1.5">
                  <span className="font-medium">{p.productName} ({p.qtySold})</span>
                  <span>₹{p.revenue.toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div className="rounded-xl border bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Top Clients</h3>
              {topClients.map((c) => (
                <div key={c.clientName} className="flex justify-between text-xs border-b pb-1.5">
                  <span className="font-medium">{c.clientName} ({c.orders})</span>
                  <span>₹{c.totalSpent.toFixed(0)}</span>
                </div>
              ))}
            </div>
            <div className="rounded-xl border bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold text-rose-600">Top Debtors</h3>
              {topDebtors.length === 0 ? (
                <p className="text-xs text-slate-400">No pending dues</p>
              ) : (
                topDebtors.map((d) => (
                  <div key={d.clientName} className="flex justify-between text-xs border-b pb-1.5">
                    <span className="font-medium">{d.clientName}</span>
                    <span className="text-rose-600">₹{d.pendingDues.toFixed(0)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
