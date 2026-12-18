"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { AlertTriangle, Plus, Wrench } from "lucide-react";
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

interface DefectiveItem {
  _id: string;
  productName: string;
  quantity: number;
  symptom: string;
  repairCost: number;
  status: "Quarantined" | "Repaired_Active" | "Scrapped";
  source: string;
  createdByName: string;
  createdAt: string;
}

export default function DefectiveInventoryPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [logOpen, setLogOpen] = useState(false);
  const [inventoryId, setInventoryId] = useState("");
  const [productName, setProductName] = useState("");
  const [quantity, setQuantity] = useState("1");
  const [symptom, setSymptom] = useState("");
  const [source, setSource] = useState("In-Store Damage");

  const [resolveItem, setResolveItem] = useState<DefectiveItem | null>(null);
  const [resStatus, setResStatus] = useState<"Repaired_Active" | "Scrapped">("Repaired_Active");
  const [repairCost, setRepairCost] = useState("0");
  const [paymentStatus, setPaymentStatus] = useState<"Paid" | "Partial" | "Pending">("Paid");
  const [paidAmount, setPaidAmount] = useState("0");
  const [prodSearch, setProdSearch] = useState("");

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-defective-table", initialPageSize: 10 });

  const { data, isLoading } = useQuery<{
    data: DefectiveItem[];
    meta: { total: number };
    products: Array<{ _id: string; productName: string; uniqueId: string }>;
    actorLevel: number;
  }>({
    queryKey: ["inv-defective", apiParams, statusFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
      });
      const res = await fetch(`/api/v1/inventory/defective?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load defective inventory");
      return res.json();
    },
  });

  const {
    data: infiniteProds,
    isLoading: loadingProds,
    hasNextPage: hasNextProds,
    isFetchingNextPage: fetchingNextProds,
    fetchNextPage: fetchNextProds,
  } = useInfiniteQuery<{
    data: Array<{ _id: string; productName: string; uniqueId: string }>;
    meta: { total: number };
  }>({
    queryKey: ["inv-defective-prods-infinite", prodSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({
        page: String(pageParam),
        limit: "20",
        search: prodSearch,
      });
      const res = await fetch(`/api/v1/inventory/products?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load products");
      return res.json();
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((s, p) => s + p.data.length, 0);
      return loaded < (lastPage.meta?.total ?? 0) ? allPages.length + 1 : undefined;
    },
  });

  const rows = data?.data ?? [];
  const total = data?.meta?.total ?? 0;
  const products = useMemo(() => {
    const pages = infiniteProds?.pages.flatMap((p) => p.data) ?? [];
    return pages.length > 0 ? pages : (data?.products ?? []);
  }, [infiniteProds, data?.products]);
  const actorLevel = data?.actorLevel ?? 7;

  const handleLog = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/defective", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        inventoryId: inventoryId || undefined,
        productName,
        quantity: Number(quantity) || 1,
        symptom,
        source,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to log defective item");
      return;
    }
    toast.success("Logged to Quarantined defective inventory");
    setLogOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["inv-defective"] });
  };

  const handleResolve = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolveItem) return;
    const res = await fetch("/api/v1/inventory/defective", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: resolveItem._id,
        status: resStatus,
        repairCost: Number(repairCost) || 0,
        paymentStatus,
        paidAmount: Number(paidAmount) || 0,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Resolution failed");
      return;
    }
    toast.success(`Resolved as ${resStatus}`);
    setResolveItem(null);
    await queryClient.invalidateQueries({ queryKey: ["inv-defective"] });
  };

  const columns = useMemo<ColumnDef<DefectiveItem>[]>(
    () => [
      {
        accessorKey: "productName",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold text-slate-900">{row.original.productName}</p>
            <p className="text-xs text-slate-500">{row.original.symptom || "No symptom noted"}</p>
          </div>
        ),
      },
      {
        accessorKey: "quantity",
        header: "Qty & Source",
        cell: ({ row }) => (
          <div className="text-xs">
            <strong>{row.original.quantity} pcs</strong> · {row.original.source}
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => <Badge variant="outline">{row.original.status}</Badge>,
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) =>
          row.original.status === "Quarantined" && actorLevel <= 5 ? (
            <div className="flex justify-center">
              <Button
                size="sm"
                variant="outline"
                className="h-7 text-xs gap-1"
                onClick={() => {
                  setResolveItem(row.original);
                  setResStatus("Repaired_Active");
                  setRepairCost("0");
                }}
              >
                <Wrench className="h-3 w-3" /> Resolve
              </Button>
            </div>
          ) : (
            <span className="text-xs text-slate-400 flex justify-center">—</span>
          ),
      },
    ],
    [actorLevel]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
            Defective Inventory
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quarantine damaged/returned items and resolve to Repaired Active or Scrapped (Maker-Checker enforced).
          </p>
        </div>
        <Button size="sm" className="gap-1.5 bg-[#1e2330] text-white" onClick={() => setLogOpen(true)}>
          <Plus className="h-4 w-4" />
          Log Defective
        </Button>
      </div>

      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[175px] h-9 text-xs">
            <SelectValue>{statusFilter === "ALL" ? "All Statuses" : statusFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="Quarantined">Quarantined</SelectItem>
            <SelectItem value="Repaired_Active">Repaired Active</SelectItem>
            <SelectItem value="Scrapped">Scrapped</SelectItem>
          </SelectContent>
        </Select>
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
          searchPlaceholder="Search product or symptom..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={logOpen} onOpenChange={setLogOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Log Defective Item</DialogTitle>
            <DialogDescription>In-Store Damage automatically deducts active stock.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLog} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Link Inventory Product (Optional)</Label>
              <InfiniteScrollSelect
                value={inventoryId}
                onChange={(v) => {
                  setInventoryId(v);
                  const found = products.find((p) => p._id === v);
                  if (found) setProductName(found.productName);
                }}
                placeholder="Search & select product"
                onSearchChange={setProdSearch}
                isLoading={loadingProds}
                hasNextPage={hasNextProds}
                isFetchingNextPage={fetchingNextProds}
                fetchNextPage={fetchNextProds}
                options={products.map((p) => ({
                  value: p._id,
                  label: `${p.productName} (${p.uniqueId})`,
                }))}
                selectedLabel={(() => {
                  const p = products.find((x) => x._id === inventoryId);
                  return p ? `${p.productName} (${p.uniqueId})` : undefined;
                })()}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Product Name</Label>
                <Input value={productName} onChange={(e) => setProductName(e.target.value)} required />
              </div>
              <div className="space-y-1.5">
                <Label>Quantity</Label>
                <Input type="number" min={1} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Source</Label>
              <Select value={source} onValueChange={(v) => setSource(v ?? "In-Store Damage")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="In-Store Damage">In-Store Damage</SelectItem>
                  <SelectItem value="Customer Return">Customer Return</SelectItem>
                  <SelectItem value="Vendor Return">Vendor Return</SelectItem>
                  <SelectItem value="Other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Symptom / Issue</Label>
              <Input value={symptom} onChange={(e) => setSymptom(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setLogOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Log Defective</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(resolveItem)} onOpenChange={(o) => !o && setResolveItem(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Resolve Defective — {resolveItem?.productName}</DialogTitle>
            <DialogDescription>Maker-Checker enforced; repair cost auto-logs a Branch Expense.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleResolve} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Resolution</Label>
              <Select
                value={resStatus}
                onValueChange={(v) => setResStatus(v as "Repaired_Active" | "Scrapped")}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Repaired_Active">Repaired Active (Restore Stock)</SelectItem>
                  <SelectItem value="Scrapped">Scrapped</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Repair Cost ₹</Label>
              <Input type="number" min={0} value={repairCost} onChange={(e) => setRepairCost(e.target.value)} />
            </div>
            {Number(repairCost) > 0 && (
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Payment Status</Label>
                  <Select value={paymentStatus} onValueChange={(v) => setPaymentStatus(v as "Paid" | "Partial" | "Pending")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Paid">Paid</SelectItem>
                      <SelectItem value="Partial">Partial</SelectItem>
                      <SelectItem value="Pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {paymentStatus === "Partial" && (
                  <div className="space-y-1.5">
                    <Label>Paid Amount ₹</Label>
                    <Input type="number" min={1} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} />
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setResolveItem(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Confirm Resolution</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
