"use client";

import { useQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import type { CrmLead, LeadStatus } from "@/lib/crm-data";

const STAGES: { key: LeadStatus; badgeClass: string }[] = [
  { key: "New", badgeClass: "bg-blue-50 text-[#2874f0]" },
  { key: "Qualified", badgeClass: "bg-purple-50 text-purple-600" },
  { key: "Proposal", badgeClass: "bg-amber-50 text-amber-600" },
  { key: "Won", badgeClass: "bg-emerald-50 text-emerald-600" },
];

export default function DealsPipelinePage() {
  const { data, isLoading } = useQuery({
    queryKey: ["deals-pipeline"],
    queryFn: async () => {
      const res = await fetch("/api/v1/crm/leads?limit=50");
      if (!res.ok) throw new Error("Failed to load deals");
      return (await res.json()) as { data: CrmLead[] };
    },
  });

  const deals = data?.data ?? [];

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Deals Pipeline
        </h1>
        <p className="text-sm text-slate-500">
          Live MongoDB pipeline breakdown of active opportunities across stages.
        </p>
      </div>

      {isLoading ? (
        <div className="text-sm text-slate-500 p-4">Loading pipeline...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {STAGES.map((stage) => {
            const items = deals.filter((l) => l.status === stage.key);
            const stageTotal = items.reduce((sum, l) => sum + l.value, 0);

            return (
              <div
                key={stage.key}
                className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-3.5 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge className={stage.badgeClass} variant="secondary">
                      {stage.key}
                    </Badge>
                    <span className="font-mono text-xs text-slate-500">
                      {items.length}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-bold text-slate-800">
                    ${stageTotal.toLocaleString("en-US")}
                  </span>
                </div>

                <Separator />

                <div className="space-y-2.5">
                  {items.map((deal) => (
                    <div
                      key={deal.id}
                      className="rounded-lg border border-slate-200/80 bg-slate-50/60 p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[11px] font-semibold text-slate-400">
                          {deal.id}
                        </span>
                        <span className="font-mono text-xs font-bold text-slate-900">
                          ${deal.value.toLocaleString("en-US")}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900">
                        {deal.company}
                      </p>
                      <p className="text-xs text-slate-500">
                        {deal.name} &middot; {deal.owner}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
