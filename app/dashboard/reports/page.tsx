"use client";

import { BarChart3, DollarSign, Target, Award } from "lucide-react";
import { INITIAL_CRM_LEADS } from "@/lib/crm-data";
import { cn } from "@/lib/utils";

export default function ReportsPage() {
  const wonDeals = INITIAL_CRM_LEADS.filter((l) => l.status === "Won");
  const totalRevenue = wonDeals.reduce((s, d) => s + d.value, 0);
  const avgDealSize = Math.round(
    INITIAL_CRM_LEADS.reduce((s, d) => s + d.value, 0) /
      INITIAL_CRM_LEADS.length
  );

  const cards = [
    {
      label: "Closed Won Revenue",
      value: `$${totalRevenue.toLocaleString("en-US")}`,
      icon: DollarSign,
      badge: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Average Deal Size",
      value: `$${avgDealSize.toLocaleString("en-US")}`,
      icon: BarChart3,
      badge: "bg-blue-50 text-[#2874f0]",
    },
    {
      label: "Qualified Opportunities",
      value: String(
        INITIAL_CRM_LEADS.filter(
          (l) => l.status === "Qualified" || l.status === "Proposal"
        ).length
      ),
      icon: Target,
      badge: "bg-purple-50 text-purple-600",
    },
    {
      label: "Top Channel",
      value: "Inbound Demo",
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
          Executive summary of pipeline attribution and closed revenue.
        </p>
      </div>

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
    </div>
  );
}
