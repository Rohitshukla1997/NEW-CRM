import { LeadsWorkspace } from "@/components/crm/leads-workspace";

export default function LeadsPage() {
  return (
    <LeadsWorkspace
      title="All Leads"
      subtitle="Filter, sort, and manage all inbound and outbound leads."
      showKpis={false}
      storageKey="novacrm-all-leads"
    />
  );
}
