import { Suspense } from "react";
import { LeadsWorkspace } from "@/components/crm/leads-workspace";

export default function LeadsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-4 text-sm text-slate-500">Loading leads...</div>
      }
    >
      <LeadsWorkspace
        title="All Leads"
        subtitle="Filter, sort, and manage all inbound and outbound leads."
        showKpis={false}
        storageKey="novacrm-all-leads"
      />
    </Suspense>
  );
}
