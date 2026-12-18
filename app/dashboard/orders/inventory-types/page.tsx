"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Boxes, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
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

interface InventoryTypeItem {
  _id: string;
  inventoryTypeName: string;
  description: string;
  createdAt: string;
}

export default function InventoryTypePage() {
  const queryClient = useQueryClient();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<InventoryTypeItem | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-inv-types-table",
    initialPageSize: 10,
  });

  const { data, isLoading } = useQuery<{
    data: InventoryTypeItem[];
    meta: { total: number };
    isSuperAdmin?: boolean;
  }>({
    queryKey: ["inv-types", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        kind: "inventory_type",
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/inventory/config?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load inventory types");
      return res.json();
    },
  });

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? rows.length;
  const isSuperAdmin = data?.isSuperAdmin ?? false;

  const openCreate = () => {
    setEditing(null);
    setName("");
    setDescription("");
    setDialogOpen(true);
  };

  const openEdit = (item: InventoryTypeItem) => {
    setEditing(item);
    setName(item.inventoryTypeName);
    setDescription(item.description ?? "");
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error("Inventory type name is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/inventory/config", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editing
            ? {
                kind: "inventory_type",
                id: editing._id,
                inventoryTypeName: name.trim(),
                description: description.trim(),
              }
            : {
                kind: "inventory_type",
                inventoryTypeName: name.trim(),
                description: description.trim(),
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Only L0–L1 can manage Inventory Types");
        return;
      }
      toast.success(editing ? "Inventory type updated" : "Inventory type created");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inv-types"] });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: InventoryTypeItem) => {
    if (!confirm(`Delete inventory type "${item.inventoryTypeName}"?`)) return;
    const res = await fetch(
      `/api/v1/inventory/config?kind=inventory_type&id=${item._id}`,
      { method: "DELETE" }
    );
    if (!res.ok) {
      toast.error("Only L0–L1 can delete");
      return;
    }
    toast.success("Inventory type deleted");
    await queryClient.invalidateQueries({ queryKey: ["inv-types"] });
  };

  const columns = useMemo<ColumnDef<InventoryTypeItem>[]>(
    () => [
      {
        accessorKey: "inventoryTypeName",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Inventory Type Name" />
        ),
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-slate-900">
            {row.original.inventoryTypeName}
          </span>
        ),
      },
      {
        accessorKey: "description",
        header: "Description",
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">
            {row.original.description || "—"}
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        header: "Created At",
        cell: ({ row }) => (
          <span className="text-xs text-slate-500">
            {row.original.createdAt
              ? new Date(row.original.createdAt).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })
              : "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) =>
          isSuperAdmin ? (
            <div className="flex items-center justify-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-slate-600 hover:text-slate-900"
                onClick={() => openEdit(row.original)}
                title="Edit Inventory Type"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-rose-600 hover:bg-rose-50"
                onClick={() => handleDelete(row.original)}
                title="Delete Inventory Type"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <span className="text-xs text-slate-400 flex justify-center">View Only</span>
          ),
      },
    ],
    [isSuperAdmin]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Boxes className="h-5 w-5 text-[#2874f0]" />
            Inventory Type (SuperAdmin Only)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Create, edit, search, and delete top-level inventory schema types used by Form Builder.
          </p>
        </div>

        {isSuperAdmin && (
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={openCreate}
          >
            <Plus className="h-4 w-4" />
            Add Inventory Type
          </Button>
        )}
      </div>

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
          searchPlaceholder="Search inventory type or description..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit Inventory Type" : "Add Inventory Type"}
            </DialogTitle>
            <DialogDescription>
              Used as selectable templates inside Form Builder.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Inventory Type Name</Label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Hardware / Electronics, IT Sector"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Input
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#1e2330] text-white"
              >
                {saving ? "Saving..." : editing ? "Save Changes" : "Create"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
