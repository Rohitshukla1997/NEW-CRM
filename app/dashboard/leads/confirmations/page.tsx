"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckCircle2,
  Download,
  FileText,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

interface ConfirmationItem {
  _id: string;
  leadId: {
    _id: string;
    leadCode: string;
    leadTitle: string;
    name: string;
    phone: string;
  } | null;
  clientConfirmation: "YES" | "NO" | "MAYBE";
  installationDate?: string | null;
  followUpDate?: string | null;
  deliveryAddress: string;
  technicianName: string;
  clientFeedback: string;
  quotationCode: string;
}

interface AppointmentOption {
  id: string;
  meetingDate: string;
  meetingType: string;
  lead: { leadCode: string; leadTitle: string; name: string } | null;
}

const OUTCOME_BADGE: Record<string, string> = {
  YES: "bg-emerald-50 text-emerald-700 border-emerald-200",
  NO: "bg-rose-50 text-rose-700 border-rose-200",
  MAYBE: "bg-amber-50 text-amber-700 border-amber-200",
};

export default function ClientConfirmationPage() {
  const queryClient = useQueryClient();

  const [outcomeFilter, setOutcomeFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ConfirmationItem | null>(null);
  const [appointmentId, setAppointmentId] = useState("");
  const [outcome, setOutcome] = useState<"YES" | "NO" | "MAYBE">("YES");
  const [installationDate, setInstallationDate] = useState("");
  const [followUpDate, setFollowUpDate] = useState("");
  const [technicianName, setTechnicianName] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [quotationCode, setQuotationCode] = useState("");
  const [clientFeedback, setClientFeedback] = useState("");
  const [saving, setSaving] = useState(false);
  const [apptSearch, setApptSearch] = useState("");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-pipeline-confirmations-table",
    initialPageSize: 10,
  });

  const { data: confData, isLoading } = useQuery<{
    data: ConfirmationItem[];
    meta: { total: number };
    stats: { total: number; yes: number; no: number; maybe: number };
    appointments: AppointmentOption[];
  }>({
    queryKey: ["pipeline-confirmations", apiParams, outcomeFilter, fromDate, toDate],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        outcome: outcomeFilter,
        ...(fromDate ? { from: fromDate } : {}),
        ...(toDate ? { to: toDate } : {}),
      });
      const res = await fetch(`/api/v1/pipeline/confirmations?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load confirmations");
      return res.json();
    },
  });

  const {
    data: infiniteAppts,
    isLoading: loadingAppts,
    hasNextPage: hasNextAppts,
    isFetchingNextPage: fetchingNextAppts,
    fetchNextPage: fetchNextAppts,
  } = useInfiniteQuery<{
    data: Array<{
      _id: string;
      meetingDate: string;
      meetingType: string;
      leadId: { leadCode: string; leadTitle: string; name: string } | null;
    }>;
    meta: { total: number };
  }>({
    queryKey: ["pipeline-appts-infinite", apptSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({
        page: String(pageParam),
        limit: "20",
        search: apptSearch,
      });
      const res = await fetch(`/api/v1/pipeline/appointments?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load appointments");
      return res.json();
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((s, p) => s + p.data.length, 0);
      return loaded < (lastPage.meta?.total ?? 0) ? allPages.length + 1 : undefined;
    },
  });

  const rows = confData?.data ?? [];
  const total = confData?.meta?.total ?? 0;
  const stats = confData?.stats ?? { total: 0, yes: 0, no: 0, maybe: 0 };
  const appointments = useMemo(() => {
    const pages = infiniteAppts?.pages.flatMap((p) =>
      p.data.map((a) => ({
        id: a._id,
        meetingDate: a.meetingDate,
        meetingType: a.meetingType,
        lead: a.leadId,
      }))
    ) ?? [];
    return pages.length > 0 ? pages : (confData?.appointments ?? []);
  }, [infiniteAppts, confData?.appointments]);

  const openCreate = () => {
    setEditing(null);
    setAppointmentId(appointments[0]?.id ?? "");
    setOutcome("YES");
    setInstallationDate("");
    setFollowUpDate("");
    setTechnicianName("");
    setDeliveryAddress("");
    setQuotationCode("");
    setClientFeedback("");
    setDialogOpen(true);
  };

  const openEdit = (c: ConfirmationItem) => {
    setEditing(c);
    setOutcome(c.clientConfirmation);
    setInstallationDate(
      c.installationDate ? new Date(c.installationDate).toISOString().slice(0, 10) : ""
    );
    setFollowUpDate(
      c.followUpDate ? new Date(c.followUpDate).toISOString().slice(0, 10) : ""
    );
    setTechnicianName(c.technicianName);
    setDeliveryAddress(c.deliveryAddress);
    setQuotationCode(c.quotationCode);
    setClientFeedback(c.clientFeedback);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && !appointmentId) {
      toast.error("Please select an appointment");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/pipeline/confirmations", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing._id } : { appointmentId }),
          clientConfirmation: outcome,
          installationDate: installationDate || null,
          followUpDate: followUpDate || null,
          technicianName,
          deliveryAddress,
          quotationCode,
          clientFeedback,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save confirmation");
        return;
      }
      toast.success(editing ? "Confirmation updated" : "Confirmation created");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["pipeline-confirmations"] });
      await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this confirmation?")) return;
    const res = await fetch(`/api/v1/pipeline/confirmations?id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete confirmation");
      return;
    }
    toast.success("Confirmation deleted");
    await queryClient.invalidateQueries({ queryKey: ["pipeline-confirmations"] });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Delete ${selectedIds.length} confirmation(s)?`)) return;
    const res = await fetch("/api/v1/pipeline/confirmations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk_delete", ids: selectedIds }),
    });
    if (!res.ok) {
      toast.error("Bulk delete failed");
      return;
    }
    toast.success(`Deleted ${selectedIds.length} confirmation(s)`);
    setSelectedIds([]);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-confirmations"] });
  };

  const columns = useMemo<ColumnDef<ConfirmationItem>[]>(
    () => [
      {
        id: "select",
        header: () => (
          <input
            type="checkbox"
            checked={rows.length > 0 && selectedIds.length === rows.length}
            onChange={(e) =>
              setSelectedIds(e.target.checked ? rows.map((r) => r._id) : [])
            }
            className="h-4 w-4 rounded border-slate-300"
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            checked={selectedIds.includes(row.original._id)}
            onChange={() =>
              setSelectedIds((prev) =>
                prev.includes(row.original._id)
                  ? prev.filter((x) => x !== row.original._id)
                  : [...prev, row.original._id]
              )
            }
            className="h-4 w-4 rounded border-slate-300"
          />
        ),
      },
      {
        id: "lead",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Client & Lead" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">
              {row.original.leadId?.name ?? "Client"}
            </p>
            <p className="text-xs text-slate-500">
              {row.original.leadId?.leadCode} · {row.original.leadId?.leadTitle}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "clientConfirmation",
        header: "Confirmation",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={`text-xs font-semibold ${OUTCOME_BADGE[row.original.clientConfirmation] ?? ""}`}
          >
            {row.original.clientConfirmation}
          </Badge>
        ),
      },
      {
        accessorKey: "installationDate",
        header: "Installation / Follow-up",
        cell: ({ row }) => (
          <div className="text-xs text-slate-600 space-y-0.5">
            <p>
              Install:{" "}
              {row.original.installationDate
                ? new Date(row.original.installationDate).toLocaleDateString()
                : "—"}
            </p>
            <p>
              Follow-up:{" "}
              {row.original.followUpDate
                ? new Date(row.original.followUpDate).toLocaleDateString()
                : "—"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "technicianName",
        header: "Technician & Quote",
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <p className="font-medium text-slate-800">
              {row.original.technicianName || "Unassigned"}
            </p>
            {row.original.quotationCode && (
              <p className="text-slate-500">Quote: {row.original.quotationCode}</p>
            )}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => (
          <div className="flex items-center justify-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-slate-600"
              onClick={() => openEdit(row.original)}
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600 hover:bg-rose-50"
              onClick={() => handleDelete(row.original._id)}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    [rows, selectedIds]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-[#2874f0]" />
            Client Confirmation
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Track YES/NO/MAYBE outcomes, installation dates, assigned technicians, and quotation links.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.length > 0 && (
            <Button variant="destructive" size="sm" className="gap-1.5" onClick={handleBulkDelete}>
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.length})
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToCsv(
                "client-confirmations.csv",
                ["Client", "Lead", "Outcome", "Technician", "Quotation"],
                rows.map((r) => [
                  r.leadId?.name ?? "",
                  r.leadId?.leadTitle ?? "",
                  r.clientConfirmation,
                  r.technicianName,
                  r.quotationCode,
                ])
              )
            }
          >
            <Download className="h-4 w-4" />
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToPdf(
                "Client Confirmations Report",
                "client-confirmations.pdf",
                ["Client", "Lead", "Outcome", "Technician", "Quotation"],
                rows.map((r) => [
                  r.leadId?.name ?? "",
                  r.leadId?.leadTitle ?? "",
                  r.clientConfirmation,
                  r.technicianName,
                  r.quotationCode,
                ])
              )
            }
          >
            <FileText className="h-4 w-4" />
            PDF
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={openCreate}
          >
            <Plus className="h-4 w-4" />
            Add Confirmation
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Confirmations</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Confirmed (YES)</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.yes}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-amber-600">Follow-Up (MAYBE)</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.maybe}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-rose-600">Declined (NO)</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.no}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={outcomeFilter} onValueChange={(v) => setOutcomeFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[155px] h-9 text-xs">
            <SelectValue placeholder="All Outcomes">
              {outcomeFilter === "ALL" ? "All Outcomes" : outcomeFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Outcomes</SelectItem>
            <SelectItem value="YES">YES</SelectItem>
            <SelectItem value="MAYBE">MAYBE</SelectItem>
            <SelectItem value="NO">NO</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="w-[155px] h-9 text-xs"
        />
        <Input
          type="date"
          value={toDate}
          onChange={(e) => setToDate(e.target.value)}
          className="w-[155px] h-9 text-xs"
        />
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <DataTable
          columns={columns}
          data={rows}
          pageCount={Math.max(1, Math.ceil(total / pagination.pageSize))}
          totalCount={total}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search technician, address, quotation..."
          isLoading={isLoading}
        />
      </div>

      {/* Add / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Confirmation" : "Add Confirmation"}</DialogTitle>
            <DialogDescription>
              Syncs outcome back to Appointment &amp; Lead automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            {!editing && (
              <div className="space-y-1.5">
                <Label>Select Appointment</Label>
                <InfiniteScrollSelect
                  value={appointmentId}
                  onChange={(v) => setAppointmentId(v)}
                  placeholder="Search & select appointment"
                  onSearchChange={setApptSearch}
                  isLoading={loadingAppts}
                  hasNextPage={hasNextAppts}
                  isFetchingNextPage={fetchingNextAppts}
                  fetchNextPage={fetchNextAppts}
                  options={appointments.map((a) => ({
                    value: a.id,
                    label: `${a.lead?.leadCode ?? ""} — ${a.lead?.name ?? "Lead"} (${a.meetingType})`,
                  }))}
                  selectedLabel={(() => {
                    const a = appointments.find((x) => x.id === appointmentId);
                    return a
                      ? `${a.lead?.leadCode ?? ""} — ${a.lead?.name ?? "Lead"} (${a.meetingType})`
                      : undefined;
                  })()}
                />
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Outcome</Label>
                <Select
                  value={outcome}
                  onValueChange={(v) => setOutcome(v as "YES" | "NO" | "MAYBE")}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="YES">YES</SelectItem>
                    <SelectItem value="MAYBE">MAYBE</SelectItem>
                    <SelectItem value="NO">NO</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Installation Date</Label>
                <Input type="date" value={installationDate} onChange={(e) => setInstallationDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Follow-up Date</Label>
                <Input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Technician Name</Label>
                <Input value={technicianName} onChange={(e) => setTechnicianName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Quotation Code</Label>
                <Input value={quotationCode} onChange={(e) => setQuotationCode(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Delivery Address</Label>
              <Input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Client Feedback</Label>
              <Input value={clientFeedback} onChange={(e) => setClientFeedback(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Confirmation"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
