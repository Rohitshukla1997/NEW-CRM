"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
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

interface InvClientItem {
  _id: string;
  clientName: string;
  phone: string;
  email: string;
  billingAddress: string;
  clientGSTIN: string;
  clientStatus: "ACTIVE" | "INACTIVE" | "BLACKLISTED";
}

export default function InventoryClientsPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [open, setOpen] = useState(false);
  const [clientName, setClientName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [clientGSTIN, setClientGSTIN] = useState("");
  const [billingAddress, setBillingAddress] = useState("");

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-clients-table", initialPageSize: 10 });

  const { data, isLoading } = useQuery<{ data: InvClientItem[]; meta: { total: number } }>({
    queryKey: ["inv-clients", apiParams, statusFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        kind: "client",
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
      });
      const res = await fetch(`/api/v1/inventory/partners?${qs.toString()}`);
      if (!res.ok) throw new Error("Access restricted to L0–L6");
      return res.json();
    },
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/partners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "client", clientName, phone, email, clientGSTIN, billingAddress }),
    });
    if (!res.ok) {
      toast.error("Failed to create client");
      return;
    }
    toast.success("Client created");
    setOpen(false);
    setClientName("");
    await queryClient.invalidateQueries({ queryKey: ["inv-clients"] });
  };

  const handleStatusChange = async (id: string, clientStatus: string) => {
    await fetch("/api/v1/inventory/partners", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "client", id, clientStatus }),
    });
    await queryClient.invalidateQueries({ queryKey: ["inv-clients"] });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete client?")) return;
    await fetch(`/api/v1/inventory/partners?kind=client&id=${id}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["inv-clients"] });
  };

  const columns = useMemo<ColumnDef<InvClientItem>[]>(
    () => [
      {
        accessorKey: "clientName",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Client" />,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold">{row.original.clientName}</p>
            <p className="text-xs text-slate-500">{row.original.phone} · {row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "clientGSTIN",
        header: "GSTIN",
        cell: ({ row }) => <Badge variant="outline" className="font-mono text-xs">{row.original.clientGSTIN || "—"}</Badge>,
      },
      {
        accessorKey: "clientStatus",
        header: "Status",
        cell: ({ row }) => (
          <Select value={row.original.clientStatus} onValueChange={(v) => handleStatusChange(row.original._id, v ?? "ACTIVE")}>
            <SelectTrigger className="h-7 w-[130px] text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ACTIVE">ACTIVE</SelectItem>
              <SelectItem value="INACTIVE">INACTIVE</SelectItem>
              <SelectItem value="BLACKLISTED">BLACKLISTED</SelectItem>
            </SelectContent>
          </Select>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => (
          <div className="flex justify-center">
            <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-600" onClick={() => handleDelete(row.original._id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-5 w-5 text-[#2874f0]" />
            Client Information (L0–L6)
          </h1>
          <p className="text-sm text-slate-500 mt-1">Manage billing clients, GSTINs, and status.</p>
        </div>
        <Button size="sm" className="bg-[#1e2330] text-white gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Client
        </Button>
      </div>

      <div className="flex items-center gap-3 rounded-xl border bg-white p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[155px] h-9 text-xs">
            <SelectValue>{statusFilter === "ALL" ? "All Statuses" : statusFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="ACTIVE">ACTIVE</SelectItem>
            <SelectItem value="INACTIVE">INACTIVE</SelectItem>
            <SelectItem value="BLACKLISTED">BLACKLISTED</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="rounded-xl border bg-white p-4">
        <DataTable
          columns={columns}
          data={data?.data ?? []}
          pageCount={Math.max(1, Math.ceil((data?.meta?.total ?? 0) / pagination.pageSize))}
          totalCount={data?.meta?.total ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search client, phone, GSTIN..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader><DialogTitle>Add Billing Client</DialogTitle></DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1.5"><Label>Client Name</Label><Input value={clientName} onChange={(e) => setClientName(e.target.value)} required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>GSTIN</Label><Input value={clientGSTIN} onChange={(e) => setClientGSTIN(e.target.value)} placeholder="15-char GSTIN" /></div>
            <div className="space-y-1.5"><Label>Billing Address</Label><Input value={billingAddress} onChange={(e) => setBillingAddress(e.target.value)} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Save Client</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
