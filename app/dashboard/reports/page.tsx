"use client";

import { useQuery } from "@tanstack/react-query";
import { BarChart3, DollarSign, Target, Award } from "lucide-react";
import { cn } from "@/lib/utils";

interface ReportsResponse {
  data: {
    summary: {
      totalInvoicedRevenue: number;
      totalCashCollected: number;
      netProfitLoss: number;
      leadsCaptured: number;
      conversionRate: number;
    };
    totalsByCategory: {
      SOCIAL: { invoiced: number };
      SHOPPING: { invoiced: number };
      MANUAL: { invoiced: number };
      SAAS_AMC: { invoiced: number };
    };
  };
}

export default function ReportsPage() {
  const { data, isLoading } = useQuery({
    queryKey: ["revenue-reports"],
    queryFn: async () => {
      const res = await fetch("/api/v1/dashboards/executive");
      if (!res.ok) throw new Error("Failed to load reports");
      return (await res.json()) as ReportsResponse;
    },
  });

  const summary = data?.data?.summary;
  const cats = data?.data?.totalsByCategory;

  const cards = [
    {
      label: "Total Invoiced Revenue",
      value: summary
        ? `$${summary.totalInvoicedRevenue.toLocaleString("en-US")}`
        : "—",
      icon: DollarSign,
      badge: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Net Profit / Loss (P&L)",
      value: summary ? `$${summary.netProfitLoss.toLocaleString("en-US")}` : "—",
      icon: BarChart3,
      badge: "bg-blue-50 text-[#2874f0]",
    },
    {
      label: "Lead Conversion Rate",
      value: summary ? `${summary.conversionRate}%` : "—",
      icon: Target,
      badge: "bg-purple-50 text-purple-600",
    },
    {
      label: "Shopping + Manual Revenue",
      value: cats
        ? `$${(cats.SHOPPING.invoiced + cats.MANUAL.invoiced).toLocaleString("en-US")}`
        : "—",
      icon: Award,
      badge: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Revenue Reports
        </h1>
        <p className="text-sm text-slate-500">
          Live MongoDB executive summary of omnichannel revenue and P&amp;L.
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500 p-4">Loading reports...</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.label}
                className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 flex items-start justify-between"
              >
                <div>
                  <p className="text-xs font-semibold text-slate-500">
                    {card.label}
                  </p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900">
                    {card.value}
                  </p>
                </div>
                <div className={cn("p-1.5 rounded-lg", card.badge)}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
