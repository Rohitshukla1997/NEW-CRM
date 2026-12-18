"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Copy,
  Download,
  FileText,
  Mail,
  MessageCircle,
  Pencil,
  Phone,
  Plus,
  Trash2,
  Users,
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
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

interface ClientItem {
  _id: string;
  clientName: string;
  phone: string;
  email: string;
  address: string;
  city: string;
  state: string;
  companyName: string;
  notes: string;
  leadCount: number;
  createdAt: string;
}

interface LinkedLeadItem {
  _id: string;
  leadCode: string;
  leadTitle: string;
  status: string;
  source: string;
  createdAt: string;
}

export default function ClientInformationPage() {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  // Add/Edit Client dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ClientItem | null>(null);
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Linked Leads modal
  const [leadsModalClient, setLeadsModalClient] = useState<ClientItem | null>(null);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-pipeline-clients-table",
    initialPageSize: 10,
  });

  const { data: clientsData, isLoading } = useQuery<{
    data: ClientItem[];
    meta: { total: number };
  }>({
    queryKey: ["pipeline-clients", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/pipeline/clients?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load clients");
      return res.json();
    },
  });

  const { data: linkedLeadsData, isLoading: loadingLinked } = useQuery<{
    data: LinkedLeadItem[];
  }>({
    queryKey: ["client-linked-leads", leadsModalClient?._id],
    enabled: Boolean(leadsModalClient),
    queryFn: async () => {
      const res = await fetch(
        `/api/v1/pipeline/leads?clientId=${leadsModalClient?._id}&limit=50`
      );
      if (!res.ok) throw new Error("Failed to load linked leads");
      return res.json();
    },
  });

  const rows = clientsData?.data ?? [];
  const total = clientsData?.meta?.total ?? 0;

  const openCreate = () => {
    setEditing(null);
    setClientName("");
    setPhone("");
    setEmail("");
    setCompanyName("");
    setAddress("");
    setCity("");
    setNotes("");
    setDialogOpen(true);
  };

  const openEdit = (c: ClientItem) => {
    setEditing(c);
    setClientName(c.clientName);
    setPhone(c.phone);
    setEmail(c.email);
    setCompanyName(c.companyName);
    setAddress(c.address);
    setCity(c.city);
    setNotes(c.notes);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientName.trim()) {
      toast.error("Client name is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/pipeline/clients", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editing ? { id: editing._id } : {}),
          clientName: clientName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          companyName: companyName.trim(),
          address: address.trim(),
          city: city.trim(),
          notes: notes.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save client");
        return;
      }
      toast.success(editing ? "Client updated & synced to leads" : "Client created");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["pipeline-clients"] });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (c: ClientItem) => {
    if (!confirm(`Delete client "${c.clientName}"?`)) return;
    const res = await fetch(`/api/v1/pipeline/clients?id=${c._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete client");
      return;
    }
    toast.success("Client deleted");
    await queryClient.invalidateQueries({ queryKey: ["pipeline-clients"] });
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    if (!confirm(`Delete ${selectedIds.length} selected client(s)?`)) return;
    const res = await fetch("/api/v1/pipeline/clients", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk_delete", ids: selectedIds }),
    });
    if (!res.ok) {
      toast.error("Bulk delete failed");
      return;
    }
    toast.success(`Deleted ${selectedIds.length} client(s)`);
    setSelectedIds([]);
    await queryClient.invalidateQueries({ queryKey: ["pipeline-clients"] });
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExportCsv = () => {
    exportRowsToCsv(
      "client-information.csv",
      ["Client Name", "Phone", "Email", "Company", "City", "Address", "Leads"],
      rows.map((r) => [
        r.clientName,
        r.phone,
        r.email,
        r.companyName,
        r.city,
        r.address,
        r.leadCount,
      ])
    );
  };

  const handleExportPdf = () => {
    exportRowsToPdf(
      "Client Information Report",
      "client-information.pdf",
      ["Client Name", "Phone", "Email", "Company", "City", "Leads"],
      rows.map((r) => [
        r.clientName,
        r.phone,
        r.email,
        r.companyName,
        r.city,
        r.leadCount,
      ])
    );
  };

  const columns = useMemo<ColumnDef<ClientItem>[]>(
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
            onChange={() => toggleSelect(row.original._id)}
            className="h-4 w-4 rounded border-slate-300"
          />
        ),
      },
      {
        accessorKey: "clientName",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Client" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">
              {row.original.clientName}
            </p>
            {row.original.companyName && (
              <p className="text-xs text-slate-500">{row.original.companyName}</p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Contact & Outreach",
        cell: ({ row }) => {
          const ph = row.original.phone;
          const em = row.original.email;
          const cleanWa = ph.replace(/\D/g, "");
          return (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-xs text-slate-800">
                <span>{ph || "—"}</span>
                {ph && (
                  <>
                    <a
                      href={`tel:${ph}`}
                      className="text-slate-500 hover:text-slate-900"
                      title="Call"
                    >
                      <Phone className="h-3.5 w-3.5" />
                    </a>
                    <a
                      href={`https://wa.me/${cleanWa}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-emerald-600 hover:text-emerald-700"
                      title="WhatsApp"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(ph);
                        toast.success("Phone copied");
                      }}
                      className="text-slate-400 hover:text-slate-700"
                      title="Copy Phone"
                    >
                      <Copy className="h-3 w-3" />
                    </button>
                  </>
                )}
              </div>
              {em && (
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <span>{em}</span>
                  <a
                    href={`https://mail.google.com/mail/?view=cm&to=${encodeURIComponent(em)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 hover:text-blue-700"
                    title="Send Gmail"
                  >
                    <Mail className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </div>
          );
        },
      },
      {
        accessorKey: "city",
        header: "Location",
        cell: ({ row }) => (
          <div className="text-xs text-slate-600 max-w-[200px] truncate">
            {[row.original.city, row.original.address].filter(Boolean).join(", ") || "—"}
          </div>
        ),
      },
      {
        accessorKey: "leadCount",
        header: "Linked Leads",
        cell: ({ row }) => (
          <Button
            size="sm"
            variant="outline"
            className="h-7 text-xs"
            onClick={() => setLeadsModalClient(row.original)}
          >
            View Leads ({row.original.leadCount})
          </Button>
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
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => openEdit(row.original)}
              title="Edit Client"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
              onClick={() => handleDelete(row.original)}
              title="Delete Client"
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
            <Users className="h-5 w-5 text-[#2874f0]" />
            Client Information
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Unique master client directory deduplicated by phone within your L4/branch scope.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {selectedIds.length > 0 && (
            <Button
              variant="destructive"
              size="sm"
              className="gap-1.5"
              onClick={handleBulkDelete}
            >
              <Trash2 className="h-4 w-4" />
              Delete Selected ({selectedIds.length})
            </Button>
          )}
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExportCsv}>
            <Download className="h-4 w-4" />
            CSV
          </Button>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={handleExportPdf}>
            <FileText className="h-4 w-4" />
            PDF
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={openCreate}
          >
            <Plus className="h-4 w-4" />
            Add Client
          </Button>
        </div>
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
          searchPlaceholder="Search client name, phone, email, city, or company..."
          isLoading={isLoading}
        />
      </div>

      {/* Add / Edit Client Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Client" : "Add Client"}</DialogTitle>
            <DialogDescription>
              {editing
                ? "Changes to name, phone, and email sync automatically to linked leads."
                : "Create a master client record."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Client Name</Label>
                <Input
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Company / Shop</Label>
                <Input
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Address</Label>
                <Input value={address} onChange={(e) => setAddress(e.target.value)} />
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
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {saving ? "Saving..." : editing ? "Save Changes" : "Create Client"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Linked Leads Modal */}
      <Dialog
        open={Boolean(leadsModalClient)}
        onOpenChange={(open) => !open && setLeadsModalClient(null)}
      >
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>
              Leads for {leadsModalClient?.clientName}
            </DialogTitle>
            <DialogDescription>
              All leads linked to this master client record.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[340px] overflow-y-auto">
            {loadingLinked ? (
              <p className="text-xs text-slate-500">Loading leads...</p>
            ) : (linkedLeadsData?.data?.length ?? 0) === 0 ? (
              <p className="text-xs text-slate-500">No leads linked yet.</p>
            ) : (
              linkedLeadsData?.data.map((l) => (
                <div
                  key={l._id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {l.leadCode} — {l.leadTitle}
                    </p>
                    <p className="text-slate-500">Source: {l.source}</p>
                  </div>
                  <Badge variant="outline">{l.status}</Badge>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
