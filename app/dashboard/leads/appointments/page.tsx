"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CalendarCheck2,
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

interface AppointmentItem {
  _id: string;
  leadId: {
    _id: string;
    leadCode: string;
    leadTitle: string;
    name: string;
    phone: string;
  } | null;
  meetingType: "In-Person" | "Virtual" | "Call";
  meetingDate: string;
  appointmentTime: string;
  agenda: string;
  meetingLocation: string;
  status: "Scheduled" | "Rescheduled" | "Cancelled" | "Completed";
  outcome: "PENDING" | "YES" | "NO" | "MAYBE";
  quotationCode: string;
  assignedToName: string;
}

interface LeadOption {
  id: string;
  leadCode: string;
  leadTitle: string;
  name: string;
}

export default function AppointmentMeetingPage() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [typeFilter, setTypeFilter] = useState("ALL");
  const [outcomeFilter, setOutcomeFilter] = useState("ALL");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Create/Edit Appointment Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<AppointmentItem | null>(null);
  const [leadId, setLeadId] = useState("");
  const [meetingType, setMeetingType] = useState<"In-Person" | "Virtual" | "Call">("In-Person");
  const [meetingDate, setMeetingDate] = useState("");
  const [appointmentTime, setAppointmentTime] = useState("11:00");
  const [agenda, setAgenda] = useState("");
  const [meetingLocation, setMeetingLocation] = useState("");
  const [quotationCode, setQuotationCode] = useState("");
  const [saving, setSaving] = useState(false);

  // Convert to Client Confirmation Dialog
  const [confirmAppt, setConfirmAppt] = useState<AppointmentItem | null>(null);
  const [confirmOutcome, setConfirmOutcome] = useState<"YES" | "NO" | "MAYBE">("YES");
  const [installDate, setInstallDate] = useState("");
  const [techName, setTechName] = useState("");
  const [deliveryAddr, setDeliveryAddr] = useState("");
  const [leadSearch, setLeadSearch] = useState("");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-pipeline-appointments-table",
    initialPageSize: 10,
  });

  const { data: apptsData, isLoading } = useQuery<{
    data: AppointmentItem[];
    meta: { total: number };
    stats: {
      total: number;
      scheduled: number;
      completed: number;
      cancelled: number;
      yes: number;
      no: number;
      maybe: number;
    };
    leads: LeadOption[];
  }>({
    queryKey: ["pipeline-appointments", apiParams, statusFilter, typeFilter, outcomeFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
        meetingType: typeFilter,
        outcome: outcomeFilter,
      });
      const res = await fetch(`/api/v1/pipeline/appointments?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load appointments");
      return res.json();
    },
  });

  const rows = apptsData?.data ?? [];
  const total = apptsData?.meta?.total ?? 0;
  const stats = apptsData?.stats ?? {
    total: 0,
    scheduled: 0,
    completed: 0,
    cancelled: 0,
    yes: 0,
    no: 0,
    maybe: 0,
  };
  const {
    data: infiniteLeads,
    isLoading: loadingLeads,
    hasNextPage: hasNextLeads,
    isFetchingNextPage: fetchingNextLeads,
    fetchNextPage: fetchNextLeads,
  } = useInfiniteQuery<{
    data: Array<{ _id: string; leadCode: string; leadTitle: string; name: string }>;
    meta: { total: number };
  }>({
    queryKey: ["pipeline-leads-infinite", leadSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({
        page: String(pageParam),
        limit: "20",
        search: leadSearch,
      });
      const res = await fetch(`/api/v1/pipeline/leads?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load leads");
      return res.json();
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((s, p) => s + p.data.length, 0);
      return loaded < (lastPage.meta?.total ?? 0) ? allPages.length + 1 : undefined;
    },
  });

  const leads = useMemo(() => {
    const pages = infiniteLeads?.pages.flatMap((p) =>
      p.data.map((l) => ({
        id: l._id,
        leadCode: l.leadCode,
        leadTitle: l.leadTitle,
        name: l.name,
      }))
    ) ?? [];
    return pages.length > 0 ? pages : (apptsData?.leads ?? []);
  }, [infiniteLeads, apptsData?.leads]);

  const openCreate = () => {
    setEditing(null);
    setLeadId(leads[0]?.id ?? "");
    setMeetingType("In-Person");
    setMeetingDate(new Date().toISOString().slice(0, 10));
    setAppointmentTime("11:00");
    setAgenda("");
    setMeetingLocation("");
    setQuotationCode("");
    setDialogOpen(true);
  };

  const openEdit = (a: AppointmentItem) => {
    setEditing(a);
    setLeadId(a.leadId?._id ?? "");
    setMeetingType(a.meetingType);
    setMeetingDate(a.meetingDate ? new Date(a.meetingDate).toISOString().slice(0, 10) : "");
    setAppointmentTime(a.appointmentTime || "11:00");
    setAgenda(a.agenda);
    setMeetingLocation(a.meetingLocation);
    setQuotationCode(a.quotationCode);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing && !leadId) {
      toast.error("Please select a lead");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/pipeline/appointments", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing._id } : { leadId }),
          meetingType,
          meetingDate,
          appointmentTime,
          agenda,
          meetingLocation,
          quotationCode,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save appointment");
        return;
      }
      toast.success(editing ? "Appointment updated" : "Appointment scheduled");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["pipeline-appointments"] });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: AppointmentItem["status"]) => {
    const res = await fetch("/api/v1/pipeline/appointments", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`Status updated to ${status}`);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-appointments"] });
  };

  const handleConvertConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmAppt) return;
    const res = await fetch("/api/v1/pipeline/confirmations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        appointmentId: confirmAppt._id,
        clientConfirmation: confirmOutcome,
        installationDate: installDate || null,
        technicianName: techName,
        deliveryAddress: deliveryAddr,
        quotationCode: confirmAppt.quotationCode,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create confirmation");
      return;
    }
    toast.success("Client confirmation recorded");
    setConfirmAppt(null);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-appointments"] });
    await queryClient.invalidateQueries({ queryKey: ["pipeline-confirmations"] });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this appointment?")) return;
    const res = await fetch(`/api/v1/pipeline/appointments?id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete appointment");
      return;
    }
    toast.success("Appointment deleted");
    await queryClient.invalidateQueries({ queryKey: ["pipeline-appointments"] });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Delete ${selectedIds.length} appointment(s)?`)) return;
    const res = await fetch("/api/v1/pipeline/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk_delete", ids: selectedIds }),
    });
    if (!res.ok) {
      toast.error("Bulk delete failed");
      return;
    }
    toast.success(`Deleted ${selectedIds.length} appointment(s)`);
    setSelectedIds([]);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-appointments"] });
  };

  const columns = useMemo<ColumnDef<AppointmentItem>[]>(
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
          <DataTableColumnHeader column={column} title="Lead & Client" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">
              {row.original.leadId?.leadTitle ?? "Lead"}
            </p>
            <p className="text-xs text-slate-500">
              {row.original.leadId?.leadCode} · {row.original.leadId?.name} ({row.original.leadId?.phone})
            </p>
          </div>
        ),
      },
      {
        accessorKey: "meetingType",
        header: "Mode & Schedule",
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <Badge variant="outline" className="text-[11px]">
              {row.original.meetingType}
            </Badge>
            <p className="text-slate-600">
              {new Date(row.original.meetingDate).toLocaleDateString()} · {row.original.appointmentTime}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Select
            value={row.original.status}
            onValueChange={(v) =>
              handleStatusChange(row.original._id, v as AppointmentItem["status"])
            }
          >
            <SelectTrigger className="h-7 w-[125px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Scheduled">Scheduled</SelectItem>
              <SelectItem value="Rescheduled">Rescheduled</SelectItem>
              <SelectItem value="Completed">Completed</SelectItem>
              <SelectItem value="Cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
        ),
      },
      {
        accessorKey: "outcome",
        header: "Outcome",
        cell: ({ row }) => (
          <Badge variant="outline" className="text-xs">
            {row.original.outcome}
          </Badge>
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
              className="h-7 w-7 text-emerald-600 hover:bg-emerald-50"
              onClick={() => {
                setConfirmAppt(row.original);
                setConfirmOutcome("YES");
                setInstallDate("");
                setTechName("");
                setDeliveryAddr("");
              }}
              title="Record Client Confirmation"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
            </Button>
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
            <CalendarCheck2 className="h-5 w-5 text-[#2874f0]" />
            Appointment Meeting
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Schedule In-Person, Virtual, or Call meetings and convert outcomes directly to Client Confirmation.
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
                "appointments.csv",
                ["Lead", "Mode", "Date", "Time", "Status", "Outcome"],
                rows.map((r) => [
                  r.leadId?.leadTitle ?? "",
                  r.meetingType,
                  r.meetingDate,
                  r.appointmentTime,
                  r.status,
                  r.outcome,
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
                "Appointment Meetings Report",
                "appointments.pdf",
                ["Lead", "Mode", "Date", "Status", "Outcome"],
                rows.map((r) => [
                  r.leadId?.leadTitle ?? "",
                  r.meetingType,
                  new Date(r.meetingDate).toLocaleDateString(),
                  r.status,
                  r.outcome,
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
            Schedule Meeting
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Meetings</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-blue-600">Scheduled</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.scheduled}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Completed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.completed}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Outcome YES</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.yes}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-amber-600">Outcome MAYBE</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.maybe}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Statuses">
              {statusFilter === "ALL" ? "All Statuses" : statusFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="Scheduled">Scheduled</SelectItem>
            <SelectItem value="Rescheduled">Rescheduled</SelectItem>
            <SelectItem value="Completed">Completed</SelectItem>
            <SelectItem value="Cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>

        <Select value={typeFilter} onValueChange={(v) => setTypeFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Modes">
              {typeFilter === "ALL" ? "All Modes" : typeFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Modes</SelectItem>
            <SelectItem value="In-Person">In-Person</SelectItem>
            <SelectItem value="Virtual">Virtual</SelectItem>
            <SelectItem value="Call">Call</SelectItem>
          </SelectContent>
        </Select>

        <Select value={outcomeFilter} onValueChange={(v) => setOutcomeFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Outcomes">
              {outcomeFilter === "ALL" ? "All Outcomes" : outcomeFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Outcomes</SelectItem>
            <SelectItem value="PENDING">PENDING</SelectItem>
            <SelectItem value="YES">YES</SelectItem>
            <SelectItem value="NO">NO</SelectItem>
            <SelectItem value="MAYBE">MAYBE</SelectItem>
          </SelectContent>
        </Select>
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
          searchPlaceholder="Search agenda, location, or quotation..."
          isLoading={isLoading}
        />
      </div>

      {/* Schedule / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Appointment" : "Schedule Appointment"}</DialogTitle>
            <DialogDescription>Link to a lead and set meeting details.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            {!editing && (
              <div className="space-y-1.5">
                <Label>Select Lead</Label>
                <InfiniteScrollSelect
                  value={leadId}
                  onChange={(v) => setLeadId(v)}
                  placeholder="Search & select lead"
                  onSearchChange={setLeadSearch}
                  isLoading={loadingLeads}
                  hasNextPage={hasNextLeads}
                  isFetchingNextPage={fetchingNextLeads}
                  fetchNextPage={fetchNextLeads}
                  options={leads.map((l) => ({
                    value: l.id,
                    label: `${l.leadCode} — ${l.leadTitle} (${l.name})`,
                  }))}
                  selectedLabel={(() => {
                    const l = leads.find((x) => x.id === leadId);
                    return l ? `${l.leadCode} — ${l.leadTitle} (${l.name})` : undefined;
                  })()}
                />
              </div>
            )}
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Mode</Label>
                <Select
                  value={meetingType}
                  onValueChange={(v) => setMeetingType(v as "In-Person" | "Virtual" | "Call")}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="In-Person">In-Person</SelectItem>
                    <SelectItem value="Virtual">Virtual</SelectItem>
                    <SelectItem value="Call">Call</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Date</Label>
                <Input type="date" value={meetingDate} onChange={(e) => setMeetingDate(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Time</Label>
                <Input type="time" value={appointmentTime} onChange={(e) => setAppointmentTime(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Location / Link</Label>
                <Input value={meetingLocation} onChange={(e) => setMeetingLocation(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Quotation Code</Label>
                <Input value={quotationCode} onChange={(e) => setQuotationCode(e.target.value)} placeholder="QT-101" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Agenda</Label>
              <Input value={agenda} onChange={(e) => setAgenda(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
                {saving ? "Saving..." : editing ? "Save Changes" : "Schedule"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Convert to Client Confirmation Dialog */}
      <Dialog open={Boolean(confirmAppt)} onOpenChange={(o) => !o && setConfirmAppt(null)}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Record Client Confirmation</DialogTitle>
            <DialogDescription>
              Updates Appointment outcome &amp; Lead status automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleConvertConfirm} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Confirmation Outcome</Label>
              <Select
                value={confirmOutcome}
                onValueChange={(v) => setConfirmOutcome(v as "YES" | "NO" | "MAYBE")}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="YES">YES (Confirmed)</SelectItem>
                  <SelectItem value="MAYBE">MAYBE (Follow-up)</SelectItem>
                  <SelectItem value="NO">NO (Rejected)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Installation Date</Label>
                <Input type="date" value={installDate} onChange={(e) => setInstallDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Technician Name</Label>
                <Input value={techName} onChange={(e) => setTechName(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Delivery Address</Label>
              <Input value={deliveryAddr} onChange={(e) => setDeliveryAddr(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setConfirmAppt(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Save Confirmation</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
