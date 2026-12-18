"use client";

import { useQuery } from "@tanstack/react-query";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

export default function FinancialReportsPage() {
  const { data, isLoading } = useQuery<{
    data: {
      kpiSummary: {
        totalSales: number;
        collectionReceived: number;
        pendingPayments: number;
        totalProfit: number;
        netProfit: number;
        profitMargin: number;
        totalBranchExpenses: number;
        totalVendorPurchases: number;
        totalVendorPayables: number;
        totalInventoryValue: number;
      };
    };
  }>({
    queryKey: ["inv-financial-reports"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/analytics");
      if (!res.ok) throw new Error("Access restricted to L0–L4");
      return res.json();
    },
  });

  const k = data?.data?.kpiSummary;
  const rows = [
    ["Total Sales Revenue", `Rs.${(k?.totalSales ?? 0).toFixed(2)}`],
    ["Collections Received", `Rs.${(k?.collectionReceived ?? 0).toFixed(2)}`],
    ["Pending Receivables", `Rs.${(k?.pendingPayments ?? 0).toFixed(2)}`],
    ["Gross Profit", `Rs.${(k?.totalProfit ?? 0).toFixed(2)}`],
    ["Total Branch Expenses", `Rs.${(k?.totalBranchExpenses ?? 0).toFixed(2)}`],
    ["Net Profit", `Rs.${(k?.netProfit ?? 0).toFixed(2)}`],
    ["Vendor Purchases", `Rs.${(k?.totalVendorPurchases ?? 0).toFixed(2)}`],
    ["Vendor Payables", `Rs.${(k?.totalVendorPayables ?? 0).toFixed(2)}`],
    ["Current Inventory Valuation", `Rs.${(k?.totalInventoryValue ?? 0).toFixed(2)}`],
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#2874f0]" />
            Financial Reports (L0–L4)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Read-only financial P&amp;L, receivables, vendor payables, and stock valuation.
          </p>
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => exportRowsToCsv("financial-report.csv", ["Metric", "Value"], rows)}
          >
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() => exportRowsToPdf("Financial Report", "financial-report.pdf", ["Metric", "Value"], rows)}
          >
            <FileText className="h-4 w-4" /> PDF
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Loading financial report...</p>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y">
          {rows.map(([label, val]) => (
            <div key={label} className="flex items-center justify-between px-5 py-3.5 text-sm">
              <span className="font-medium text-slate-700">{label}</span>
              <span className="font-bold text-slate-900">{val}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
