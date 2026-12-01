"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";
import {
  DollarSign,
  Users,
  TrendingUp,
  Clock,
  Plus,
  LayoutList,
  LayoutGrid,
  Mail,
  Phone,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { DateRangeFilter } from "@/components/ui/DateRangeFilter";
import { useDataTable } from "@/hooks/use-data-table";
import {
  INITIAL_CRM_LEADS,
  queryCrmLeads,
  type CrmLead,
  type LeadStatus,
} from "@/lib/crm-data";
import { cn } from "@/lib/utils";

const STATUS_BADGE_STYLES: Record<LeadStatus, string> = {
  New: "bg-blue-50 text-[#2874f0] border-blue-200/80",
  Qualified: "bg-purple-50 text-purple-600 border-purple-200/80",
  Proposal: "bg-amber-50 text-amber-700 border-amber-200/80",
  Won: "bg-emerald-50 text-emerald-700 border-emerald-200/80",
  Lost: "bg-slate-100 text-slate-600 border-slate-200",
};

const PIPELINE_STEPS: LeadStatus[] = ["New", "Qualified", "Proposal", "Won"];
const STATUS_TABS: (LeadStatus | "All")[] = [
  "All",
  "New",
  "Qualified",
  "Proposal",
  "Won",
  "Lost",
];

function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(value);
}

interface LeadsWorkspaceProps {
  title?: string;
  subtitle?: string;
  showKpis?: boolean;
  storageKey?: string;
}

export function LeadsWorkspace({
  title = "CRM Overview",
  subtitle = "Track pipeline velocity, qualified leads, and deal conversions.",
  showKpis = true,
  storageKey = "novacrm-leads-table",
}: LeadsWorkspaceProps) {
  const [leads, setLeads] = useState<CrmLead[]>(INITIAL_CRM_LEADS);
  const [statusFilter, setStatusFilter] = useState<LeadStatus | "All">("All");
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [selectedLead, setSelectedLead] = useState<CrmLead | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  // New lead form state
  const [newName, setNewName] = useState("");
  const [newCompany, setNewCompany] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newValue, setNewValue] = useState("25000");
  const [newStatus, setNewStatus] = useState<LeadStatus>("New");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey,
    initialPageSize: 10,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["crm-leads", leads, apiParams, statusFilter, dateRange],
    queryFn: () =>
      queryCrmLeads(leads, {
        ...apiParams,
        status: statusFilter,
        dateRange,
      }),
  });

  const kpiMetrics = useMemo(() => {
    const totalPipeline = leads
      .filter((l) => l.status !== "Lost")
      .reduce((sum, l) => sum + l.value, 0);
    const wonValue = leads
      .filter((l) => l.status === "Won")
      .reduce((sum, l) => sum + l.value, 0);
    const activeCount = leads.filter(
      (l) => l.status !== "Won" && l.status !== "Lost"
    ).length;
    const winRate =
      leads.length > 0
        ? Math.round(
            (leads.filter((l) => l.status === "Won").length / leads.length) *
              100
          )
        : 0;

    return [
      {
        label: "Total Pipeline",
        value: formatCurrency(totalPipeline),
        delta: "+14.2% vs last month",
        icon: DollarSign,
        badgeClass: "bg-emerald-50 text-emerald-600",
      },
      {
        label: "Active Leads",
        value: String(activeCount),
        delta: `${leads.length} total records`,
        icon: Users,
        badgeClass: "bg-blue-50 text-[#2874f0]",
      },
      {
        label: "Closed Won",
        value: formatCurrency(wonValue),
        delta: `${winRate}% conversion rate`,
        icon: TrendingUp,
        badgeClass: "bg-purple-50 text-purple-600",
      },
      {
        label: "Avg. Response Time",
        value: "11m",
        delta: "Within 15m SLA target",
        icon: Clock,
        badgeClass: "bg-amber-50 text-amber-600",
      },
    ];
  }, [leads]);

  const columns = useMemo<ColumnDef<CrmLead>[]>(
    () => [
      {
        accessorKey: "id",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Lead ID" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs font-semibold text-slate-700">
            {row.original.id}
          </span>
        ),
      },
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Contact" />
        ),
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold text-slate-900">
              {row.original.name}
            </p>
            <p className="text-xs text-slate-500">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "company",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Company" />
        ),
        cell: ({ row }) => (
          <span className="text-sm font-medium text-slate-700">
            {row.original.company}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Stage" />
        ),
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={cn(
              "text-xs font-semibold rounded-md",
              STATUS_BADGE_STYLES[row.original.status]
            )}
          >
            {row.original.status}
          </Badge>
        ),
      },
      {
        accessorKey: "value",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Deal Value" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-sm font-semibold text-slate-900">
            {formatCurrency(row.original.value)}
          </span>
        ),
      },
      {
        accessorKey: "owner",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Owner" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-medium text-slate-600">
            {row.original.owner}
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Created" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-500">
            {row.original.createdAt}
          </span>
        ),
      },
    ],
    []
  );

  const handleCreateLead = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newCompany.trim() || !newEmail.trim()) {
      toast.error("Please fill in name, company, and email.");
      return;
    }

    const numericValue = Math.max(0, Number(newValue) || 0);
    const created: CrmLead = {
      id: `LD-${1043 + leads.length}`,
      name: newName.trim(),
      company: newCompany.trim(),
      email: newEmail.trim(),
      phone: "+1 (415) 555-0199",
      value: numericValue,
      status: newStatus,
      owner: "Admin User",
      source: "Manual Entry",
      createdAt: new Date().toISOString().slice(0, 10),
    };

    setLeads((prev) => [created, ...prev]);
    setIsNewModalOpen(false);
    setNewName("");
    setNewCompany("");
    setNewEmail("");
    setNewValue("25000");
    setNewStatus("New");
    toast.success(`Added ${created.name} to pipeline`);
  };

  const handleStageUpdate = (leadId: string, nextStatus: LeadStatus) => {
    setLeads((prev) =>
      prev.map((item) =>
        item.id === leadId ? { ...item, status: nextStatus } : item
      )
    );
    setSelectedLead((prev) =>
      prev && prev.id === leadId ? { ...prev, status: nextStatus } : prev
    );
    toast.success(`Updated ${leadId} stage to ${nextStatus}`);
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            {title}
          </h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <DateRangeFilter value={dateRange} onChange={setDateRange} />

          <Dialog open={isNewModalOpen} onOpenChange={setIsNewModalOpen}>
            <DialogTrigger
              render={
                <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg" />
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              New Lead
            </DialogTrigger>
            <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900">
                  Create New Lead
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Add a new prospect to your CRM sales pipeline.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateLead} className="space-y-4 pt-2">
                <div className="space-y-1.5">
                  <Label
                    htmlFor="lead-name"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Full Name
                  </Label>
                  <Input
                    id="lead-name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Jordan Taylor"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label
                    htmlFor="lead-company"
                    className="text-xs font-semibold text-slate-700"
                  >
                    Company
                  </Label>
                  <Input
                    id="lead-company"
                    value={newCompany}
                    onChange={(e) => setNewCompany(e.target.value)}
                    placeholder="e.g. Acme Corp"
                    required
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="lead-email"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Work Email
                    </Label>
                    <Input
                      id="lead-email"
                      type="email"
                      value={newEmail}
                      onChange={(e) => setNewEmail(e.target.value)}
                      placeholder="jordan@acme.com"
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="lead-value"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Deal Value (USD)
                    </Label>
                    <Input
                      id="lead-value"
                      type="number"
                      min={0}
                      value={newValue}
                      onChange={(e) => setNewValue(e.target.value)}
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Initial Stage
                  </Label>
                  <Select
                    value={newStatus}
                    onValueChange={(val) => setNewStatus(val as LeadStatus)}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PIPELINE_STEPS.map((stage) => (
                        <SelectItem key={stage} value={stage}>
                          {stage}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsNewModalOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                  >
                    Save Lead
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* KPI Cards */}
      {showKpis && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {kpiMetrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div
                key={metric.label}
                className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-500">
                    {metric.label}
                  </p>
                  <p className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                    {metric.value}
                  </p>
                  <p className="text-xs text-slate-500">{metric.delta}</p>
                </div>
                <div className={cn("p-1.5 rounded-lg", metric.badgeClass)}>
                  <Icon className="h-4 w-4" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Filter Bar & Segmented Toggle */}
      <div className="rounded-xl bg-white border border-slate-200 shadow-2xs p-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {STATUS_TABS.map((tab) => {
            const active = statusFilter === tab;
            const count = data?.statusCounts?.[tab] ?? 0;
            return (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab);
                  setPagination((prev) => ({ ...prev, pageIndex: 0 }));
                }}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1.5",
                  active
                    ? "bg-[#1e2330] text-white"
                    : "text-slate-600 hover:bg-slate-100"
                )}
              >
                <span>{tab}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] px-1.5 py-0.5 rounded-md",
                    active
                      ? "bg-white/15 text-white"
                      : "bg-slate-100 text-slate-600"
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
              viewMode === "table"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <LayoutList className="h-3.5 w-3.5" />
            Table
          </button>
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={cn(
              "px-2.5 py-1 rounded-md text-xs font-semibold inline-flex items-center gap-1.5 transition-colors",
              viewMode === "cards"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Cards
          </button>
        </div>
      </div>

      {/* DataTable or Cards View */}
      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={data?.rows ?? []}
          totalCount={data?.totalCount ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search leads, companies, emails..."
          isLoading={isLoading}
          ariaLabel="CRM leads pipeline table"
          onRowClick={(lead) => setSelectedLead(lead)}
        />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {(data?.rows ?? []).map((lead) => (
            <button
              key={lead.id}
              type="button"
              onClick={() => setSelectedLead(lead)}
              className="text-left bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 hover:border-slate-300 transition-colors space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                    {lead.id}
                  </span>
                  <h3 className="text-sm font-bold text-slate-900">
                    {lead.name}
                  </h3>
                  <p className="text-xs text-slate-500">{lead.company}</p>
                </div>
                <Badge
                  variant="outline"
                  className={cn(
                    "text-xs font-semibold rounded-md",
                    STATUS_BADGE_STYLES[lead.status]
                  )}
                >
                  {lead.status}
                </Badge>
              </div>
              <Separator />
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">{lead.owner}</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCurrency(lead.value)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Slide-Over Detail Drawer */}
      <Sheet
        open={Boolean(selectedLead)}
        onOpenChange={(open) => {
          if (!open) setSelectedLead(null);
        }}
      >
        <SheetContent className="sm:max-w-xl p-6 overflow-y-auto bg-white">
          {selectedLead && (
            <div className="space-y-6">
              <SheetHeader className="space-y-2 text-left p-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-semibold text-slate-400">
                    {selectedLead.id}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-semibold",
                      STATUS_BADGE_STYLES[selectedLead.status]
                    )}
                  >
                    {selectedLead.status}
                  </Badge>
                </div>
                <SheetTitle className="text-xl font-bold text-slate-900">
                  {selectedLead.name}
                </SheetTitle>
                <SheetDescription className="text-sm text-slate-500 flex items-center gap-1.5">
                  <Building2 className="h-4 w-4 text-slate-400" />
                  {selectedLead.company}
                </SheetDescription>
              </SheetHeader>

              <Separator />

              {/* Pipeline Stepper */}
              <div className="space-y-2.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Pipeline Stage
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {PIPELINE_STEPS.map((step, index) => {
                    const currentIdx = PIPELINE_STEPS.indexOf(
                      selectedLead.status
                    );
                    const isCompleted =
                      selectedLead.status !== "Lost" && currentIdx >= index;
                    return (
                      <button
                        key={step}
                        type="button"
                        onClick={() => handleStageUpdate(selectedLead.id, step)}
                        className={cn(
                          "rounded-lg border p-2 text-left transition-colors",
                          isCompleted
                            ? "border-[#2874f0] bg-blue-50/70 text-[#2874f0]"
                            : "border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-[11px] font-semibold">
                            0{index + 1}
                          </span>
                          {isCompleted && (
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          )}
                        </div>
                        <p className="mt-1 text-xs font-semibold">{step}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <Separator />

              {/* Contact & Deal Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">
                    Deal Value
                  </p>
                  <p className="font-mono text-xl font-bold text-slate-900">
                    {formatCurrency(selectedLead.value)}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 p-3.5 space-y-1">
                  <p className="text-xs font-semibold text-slate-500">
                    Assigned Owner
                  </p>
                  <p className="text-sm font-semibold text-slate-900">
                    {selectedLead.owner}
                  </p>
                  <p className="text-xs text-slate-500">
                    Source: {selectedLead.source}
                  </p>
                </div>
              </div>

              <div className="space-y-3 rounded-xl border border-slate-200/80 p-4">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Contact Information
                </p>
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <Mail className="h-4 w-4 text-slate-400" />
                  <span>{selectedLead.email}</span>
                </div>
                <div className="flex items-center gap-2.5 text-sm text-slate-700">
                  <Phone className="h-4 w-4 text-slate-400" />
                  <span className="font-mono">{selectedLead.phone}</span>
                </div>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
