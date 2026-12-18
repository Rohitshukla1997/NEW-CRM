"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Plus, Trash2, Truck } from "lucide-react";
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

interface VendorItem {
  _id: string;
  vendorName: string;
  vendorGSTIN: string;
  phone: string;
  email: string;
  status: "ACTIVE" | "INACTIVE" | "BLACKLISTED";
}

export default function VendorManagementPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [vendorName, setVendorName] = useState("");
  const [vendorGSTIN, setVendorGSTIN] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-vendors-table", initialPageSize: 10 });

  const { data, isLoading } = useQuery<{ data: VendorItem[]; meta: { total: number } }>({
    queryKey: ["inv-vendors", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        kind: "vendor",
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/inventory/partners?${qs.toString()}`);
      if (!res.ok) throw new Error("Access restricted to L0–L5");
      return res.json();
    },
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/partners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "vendor", vendorName, vendorGSTIN, phone, email }),
    });
    if (!res.ok) {
      toast.error("Failed to add vendor");
      return;
    }
    toast.success("Vendor added");
    setOpen(false);
    setVendorName("");
    await queryClient.invalidateQueries({ queryKey: ["inv-vendors"] });
  };

  const handleStatusChange = async (id: string, status: string) => {
    await fetch("/api/v1/inventory/partners", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "vendor", id, status }),
    });
    await queryClient.invalidateQueries({ queryKey: ["inv-vendors"] });
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete vendor?")) return;
    await fetch(`/api/v1/inventory/partners?kind=vendor&id=${id}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["inv-vendors"] });
  };

  const columns = useMemo<ColumnDef<VendorItem>[]>(
    () => [
      {
        accessorKey: "vendorName",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Vendor" />,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold">{row.original.vendorName}</p>
            <p className="text-xs text-slate-500">{row.original.phone} · {row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "vendorGSTIN",
        header: "GSTIN",
        cell: ({ row }) => <Badge variant="outline" className="font-mono text-xs">{row.original.vendorGSTIN || "—"}</Badge>,
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Select value={row.original.status} onValueChange={(v) => handleStatusChange(row.original._id, v ?? "ACTIVE")}>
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
            <Truck className="h-5 w-5 text-[#2874f0]" />
            Vendor Management (L0–L5)
          </h1>
          <p className="text-sm text-slate-500 mt-1">Manage suppliers, GSTINs, and vendor status.</p>
        </div>
        <Button size="sm" className="bg-[#1e2330] text-white gap-1.5" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> Add Vendor
        </Button>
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
          searchPlaceholder="Search vendor name, phone, GSTIN..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader><DialogTitle>Add Vendor</DialogTitle></DialogHeader>
          <form onSubmit={handleAdd} className="space-y-3">
            <div className="space-y-1.5"><Label>Vendor Name</Label><Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} required /></div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5"><Label>Phone</Label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
              <div className="space-y-1.5"><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            </div>
            <div className="space-y-1.5"><Label>GSTIN</Label><Input value={vendorGSTIN} onChange={(e) => setVendorGSTIN(e.target.value)} /></div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Save Vendor</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
