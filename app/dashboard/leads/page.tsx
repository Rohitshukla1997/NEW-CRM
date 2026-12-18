"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CalendarPlus,
  Download,
  FileText,
  History,
  Pencil,
  Plus,
  Target,
  Trash2,
  Upload,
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
import { useDataTable } from "@/hooks/use-data-table";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

interface LeadItem {
  _id: string;
  leadCode: string;
  leadTitle: string;
  name: string;
  shopName: string;
  phone: string;
  email: string;
  city: string;
  source: string;
  leadFrom: string;
  status: "new" | "in-progress" | "interested" | "completed" | "rejected";
  value: number;
  notes: string;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  new: "bg-sky-50 text-sky-700 border-sky-200",
  "in-progress": "bg-amber-50 text-amber-700 border-amber-200",
  interested: "bg-indigo-50 text-indigo-700 border-indigo-200",
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
};

export default function LeadGenerationPage() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sourceFilter, setSourceFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add/Edit Lead Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<LeadItem | null>(null);
  const [leadTitle, setLeadTitle] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [shopName, setShopName] = useState("");
  const [city, setCity] = useState("");
  const [value, setValue] = useState("0");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Bulk CSV Import Dialog
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");
  const [importing, setImporting] = useState(false);

  // Quick Schedule Appointment Dialog
  const [apptLead, setApptLead] = useState<LeadItem | null>(null);
  const [apptDate, setApptDate] = useState("");
  const [apptType, setApptType] = useState<"In-Person" | "Virtual" | "Call">("In-Person");
  const [apptAgenda, setApptAgenda] = useState("");

  // 360° Timeline Dialog
  const [timelineLead, setTimelineLead] = useState<LeadItem | null>(null);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-pipeline-leads-table",
    initialPageSize: 10,
  });

  const { data: leadsData, isLoading } = useQuery<{
    data: LeadItem[];
    meta: { total: number };
    statusCounts: Record<string, number>;
  }>({
    queryKey: ["pipeline-leads", apiParams, statusFilter, sourceFilter, fromDate, toDate],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
        source: sourceFilter,
        ...(fromDate ? { from: fromDate } : {}),
        ...(toDate ? { to: toDate } : {}),
      });
      const res = await fetch(`/api/v1/pipeline/leads?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load leads");
      return res.json();
    },
  });

  const { data: timelineData, isLoading: loadingTimeline } = useQuery<{
    data: {
      lead: LeadItem | null;
      appointments: Array<{
        _id: string;
        meetingType: string;
        meetingDate: string;
        status: string;
        outcome: string;
        agenda: string;
      }>;
      confirmations: Array<{
        _id: string;
        clientConfirmation: string;
        installationDate?: string;
        technicianName: string;
        createdAt: string;
      }>;
    };
  }>({
    queryKey: ["lead-timeline", timelineLead?._id],
    enabled: Boolean(timelineLead),
    queryFn: async () => {
      const res = await fetch(
        `/api/v1/pipeline/appointments?timelineLeadId=${timelineLead?._id}`
      );
      if (!res.ok) throw new Error("Failed to load timeline");
      return res.json();
    },
  });

  const rows = leadsData?.data ?? [];
  const total = leadsData?.meta?.total ?? 0;
  const counts = leadsData?.statusCounts ?? {
    ALL: 0,
    new: 0,
    "in-progress": 0,
    interested: 0,
    completed: 0,
    rejected: 0,
  };

  const openCreate = () => {
    setEditing(null);
    setLeadTitle("");
    setName("");
    setPhone("");
    setEmail("");
    setShopName("");
    setCity("");
    setValue("0");
    setNotes("");
    setDialogOpen(true);
  };

  const openEdit = (l: LeadItem) => {
    setEditing(l);
    setLeadTitle(l.leadTitle);
    setName(l.name);
    setPhone(l.phone);
    setEmail(l.email);
    setShopName(l.shopName);
    setCity(l.city);
    setValue(String(l.value ?? 0));
    setNotes(l.notes);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leadTitle.trim() || !name.trim()) {
      toast.error("Lead title and contact name are required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/pipeline/leads", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing._id } : {}),
          leadTitle: leadTitle.trim(),
          name: name.trim(),
          phone: phone.trim(),
          email: email.trim(),
          shopName: shopName.trim(),
          city: city.trim(),
          value: Number(value) || 0,
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save lead");
        return;
      }
      toast.success(editing ? "Lead updated" : "Lead & Client created");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
      await queryClient.invalidateQueries({ queryKey: ["pipeline-clients"] });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: LeadItem["status"]) => {
    const res = await fetch("/api/v1/pipeline/leads", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`Status updated to ${status}`);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
  };

  const handleDelete = async (l: LeadItem) => {
    if (!confirm(`Delete lead "${l.leadTitle}"?`)) return;
    const res = await fetch(`/api/v1/pipeline/leads?id=${l._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete lead");
      return;
    }
    toast.success("Lead deleted");
    await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Delete ${selectedIds.length} selected lead(s)?`)) return;
    const res = await fetch("/api/v1/pipeline/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk_delete", ids: selectedIds }),
    });
    if (!res.ok) {
      toast.error("Bulk delete failed");
      return;
    }
    toast.success(`Deleted ${selectedIds.length} lead(s)`);
    setSelectedIds([]);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      toast.error("Paste CSV rows first (leadTitle, name, phone, email, city)");
      return;
    }

    const parsedRows = lines
      .filter((l, idx) => !(idx === 0 && l.toLowerCase().includes("leadtitle")))
      .map((line) => {
        const [lt, nm, ph, em, ct] = line.split(",").map((s) => s.trim());
        return { leadTitle: lt, name: nm, phone: ph, email: em, city: ct };
      });

    setImporting(true);
    try {
      const res = await fetch("/api/v1/pipeline/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind: "bulk_import", rows: parsedRows }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Import failed");
        return;
      }
      toast.success(
        `Imported ${json.createdCount} leads (${json.skippedCount} duplicates skipped)`
      );
      setImportOpen(false);
      setCsvText("");
      await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
      await queryClient.invalidateQueries({ queryKey: ["pipeline-clients"] });
    } finally {
      setImporting(false);
    }
  };

  const handleScheduleAppointment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apptLead || !apptDate) return;
    const res = await fetch("/api/v1/pipeline/appointments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        leadId: apptLead._id,
        meetingType: apptType,
        meetingDate: apptDate,
        agenda: apptAgenda || `Meeting with ${apptLead.name}`,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to schedule appointment");
      return;
    }
    toast.success("Appointment scheduled");
    setApptLead(null);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-leads"] });
  };

  const columns = useMemo<ColumnDef<LeadItem>[]>(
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
        accessorKey: "leadTitle",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Lead" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5 max-w-[260px]">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {row.original.leadTitle}
            </p>
            <p className="text-xs text-slate-500">
              {row.original.leadCode} · {row.original.name}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Contact",
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <p className="font-medium text-slate-800">{row.original.phone || "—"}</p>
            <p className="text-slate-500">{row.original.email || "—"}</p>
          </div>
        ),
      },
      {
        accessorKey: "source",
        header: "Source",
        cell: ({ row }) => (
          <Badge variant="outline" className="text-xs">
            {row.original.source.replace("_", " ")}
          </Badge>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Select
            value={row.original.status}
            onValueChange={(v) =>
              handleStatusChange(row.original._id, v as LeadItem["status"])
            }
          >
            <SelectTrigger
              className={`h-7 w-[126px] text-xs font-medium ${STATUS_BADGE[row.original.status] ?? ""}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="new">new</SelectItem>
              <SelectItem value="in-progress">in-progress</SelectItem>
              <SelectItem value="interested">interested</SelectItem>
              <SelectItem value="completed">completed</SelectItem>
              <SelectItem value="rejected">rejected</SelectItem>
            </SelectContent>
          </Select>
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
              className="h-7 w-7 text-blue-600 hover:bg-blue-50"
              onClick={() => {
                setApptLead(row.original);
                setApptDate(new Date().toISOString().slice(0, 10));
                setApptAgenda("");
              }}
              title="Schedule Appointment"
            >
              <CalendarPlus className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => setTimelineLead(row.original)}
              title="360° Timeline"
            >
              <History className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => openEdit(row.original)}
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600 hover:bg-rose-50"
              onClick={() => handleDelete(row.original)}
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
            <Target className="h-5 w-5 text-[#2874f0]" />
            Lead Generation
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Capture leads, deduplicate clients automatically, schedule appointments, and view 360° timelines.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.length > 0 && (
            <Button variant="destructive" size="sm" className="gap-1.5" onClick={handleBulkDelete}>
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.length})
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setImportOpen(true)}>
            <Upload className="h-4 w-4" />
            Bulk Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToCsv(
                "lead-generation.csv",
                ["Code", "Lead Title", "Name", "Phone", "Email", "Source", "Status"],
                rows.map((r) => [r.leadCode, r.leadTitle, r.name, r.phone, r.email, r.source, r.status])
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
                "Lead Generation Report",
                "lead-generation.pdf",
                ["Code", "Lead Title", "Name", "Phone", "Source", "Status"],
                rows.map((r) => [r.leadCode, r.leadTitle, r.name, r.phone, r.source, r.status])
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
            Add Lead
          </Button>
        </div>
      </div>

      {/* Status Pills */}
      <div className="flex flex-wrap items-center gap-2">
        {(["ALL", "new", "in-progress", "interested", "completed", "rejected"] as const).map((st) => (
          <button
            key={st}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              statusFilter === st
                ? "bg-[#1e2330] text-white border-[#1e2330]"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            {st === "ALL" ? "All Leads" : st} ({counts[st] ?? 0})
          </button>
        ))}
      </div>

      {/* Source & Date Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[165px] h-9 text-xs">
            <SelectValue placeholder="All Sources">
              {sourceFilter === "ALL" ? "All Sources" : sourceFilter.replace("_", " ")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Sources</SelectItem>
            <SelectItem value="manual">Manual</SelectItem>
            <SelectItem value="meta_ads">Meta Ads</SelectItem>
            <SelectItem value="google_ads">Google Ads</SelectItem>
            <SelectItem value="linkedin_ads">LinkedIn Ads</SelectItem>
            <SelectItem value="bulk_import">Bulk Import</SelectItem>
            <SelectItem value="flipkart">Flipkart</SelectItem>
            <SelectItem value="amazon">Amazon</SelectItem>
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
          searchPlaceholder="Search lead code, title, name, phone, or city..."
          isLoading={isLoading}
        />
      </div>

      {/* Add / Edit Lead Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Lead" : "Add Lead"}</DialogTitle>
            <DialogDescription>
              Automatically matches or creates a unique Client record by phone/email.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Lead Title</Label>
              <Input
                value={leadTitle}
                onChange={(e) => setLeadTitle(e.target.value)}
                placeholder="e.g. Solar Rooftop Inquiry"
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Contact Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Shop / Company</Label>
                <Input value={shopName} onChange={(e) => setShopName(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Deal Value</Label>
                <Input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Lead"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Import Modal */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Bulk Import Leads (Smart Deduplication)</DialogTitle>
            <DialogDescription>
              Paste CSV rows: <code>leadTitle, name, phone, email, city</code>. Duplicate (phone + leadTitle) rows are skipped automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkImport} className="space-y-3">
            <textarea
              value={csvText}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setCsvText(e.target.value)}
              placeholder={"Solar Inquiry, Piyush Sharma, 9876543210, piyush@mail.com, Pune"}
              rows={6}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={importing} className="bg-[#1e2330] text-white">
                {importing ? "Importing..." : "Import Leads"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Quick Schedule Appointment Modal */}
      <Dialog open={Boolean(apptLead)} onOpenChange={(o) => !o && setApptLead(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Schedule Appointment</DialogTitle>
            <DialogDescription>
              For {apptLead?.name} ({apptLead?.leadTitle})
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleScheduleAppointment} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Meeting Type</Label>
              <Select
                value={apptType}
                onValueChange={(v) => setApptType(v as "In-Person" | "Virtual" | "Call")}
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
              <Label>Meeting Date</Label>
              <Input type="date" value={apptDate} onChange={(e) => setApptDate(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Agenda</Label>
              <Input value={apptAgenda} onChange={(e) => setApptAgenda(e.target.value)} placeholder="Demo / Site Visit" />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setApptLead(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Schedule</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* 360° Timeline Modal */}
      <Dialog open={Boolean(timelineLead)} onOpenChange={(o) => !o && setTimelineLead(null)}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>360° Lead Timeline — {timelineLead?.leadCode}</DialogTitle>
            <DialogDescription>{timelineLead?.leadTitle} ({timelineLead?.name})</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 max-h-[360px] overflow-y-auto text-xs">
            {loadingTimeline ? (
              <p className="text-slate-500">Loading timeline...</p>
            ) : (
              <>
                <div className="rounded-lg border p-3 bg-slate-50">
                  <p className="font-semibold text-slate-900">1. Lead Created ({timelineLead?.source})</p>
                  <p className="text-slate-500">Status: {timelineLead?.status}</p>
                </div>
                {(timelineData?.data?.appointments ?? []).map((a) => (
                  <div key={a._id} className="rounded-lg border p-3">
                    <p className="font-semibold text-slate-900">
                      2. Appointment ({a.meetingType}) — {new Date(a.meetingDate).toLocaleDateString()}
                    </p>
                    <p className="text-slate-500">Status: {a.status} · Outcome: {a.outcome}</p>
                  </div>
                ))}
                {(timelineData?.data?.confirmations ?? []).map((c) => (
                  <div key={c._id} className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                    <p className="font-semibold text-slate-900">
                      3. Client Confirmation: {c.clientConfirmation}
                    </p>
                    {c.technicianName && <p className="text-slate-600">Technician: {c.technicianName}</p>}
                  </div>
                ))}
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
