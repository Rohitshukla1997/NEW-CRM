"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { FileText, Plus, XCircle } from "lucide-react";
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

interface BillItem {
  _id: string;
  billNumber: string;
  vendorName: string;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  paymentStatus: "Pending" | "Partial" | "Paid";
  billStatus: "ACTIVE" | "VOIDED";
}

export default function VendorBillingPage() {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [vendorId, setVendorId] = useState("");
  const [inventoryId, setInventoryId] = useState("");
  const [quantityPurchased, setQuantityPurchased] = useState("10");
  const [defectivePieces, setDefectivePieces] = useState("0");
  const [costPrice, setCostPrice] = useState("500");
  const [paidAmount, setPaidAmount] = useState("0");
  const [purchaseExpense, setPurchaseExpense] = useState(true);
  const [vendorSearch, setVendorSearch] = useState("");
  const [prodSearch, setProdSearch] = useState("");

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-vendor-bills-table", initialPageSize: 10 });

  const { data, isLoading } = useQuery<{
    data: BillItem[];
    meta: { total: number };
    vendors: Array<{ _id: string; vendorName: string }>;
    products: Array<{ _id: string; productName: string; uniqueId: string }>;
  }>({
    queryKey: ["inv-vendor-bills", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/inventory/vendor-bills?${qs.toString()}`);
      if (!res.ok) throw new Error("Access restricted to L0–L5");
      return res.json();
    },
  });

  const {
    data: infiniteVendors,
    isLoading: loadingVendors,
    hasNextPage: hasNextVendors,
    isFetchingNextPage: fetchingNextVendors,
    fetchNextPage: fetchNextVendors,
  } = useInfiniteQuery<{ data: Array<{ _id: string; vendorName: string }>; meta: { total: number } }>({
    queryKey: ["inv-vendors-infinite", vendorSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({
        kind: "vendor",
        page: String(pageParam),
        limit: "20",
        search: vendorSearch,
      });
      const res = await fetch(`/api/v1/inventory/partners?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load vendors");
      return res.json();
    },
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((s, p) => s + p.data.length, 0);
      return loaded < (lastPage.meta?.total ?? 0) ? allPages.length + 1 : undefined;
    },
  });

  const {
    data: infiniteProds,
    isLoading: loadingProds,
    hasNextPage: hasNextProds,
    isFetchingNextPage: fetchingNextProds,
    fetchNextPage: fetchNextProds,
  } = useInfiniteQuery<{ data: Array<{ _id: string; productName: string; uniqueId: string }>; meta: { total: number } }>({
    queryKey: ["inv-vb-prods-infinite", prodSearch],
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

  const vendors = useMemo(() => {
    const pages = infiniteVendors?.pages.flatMap((p) => p.data) ?? [];
    return pages.length > 0 ? pages : (data?.vendors ?? []);
  }, [infiniteVendors, data?.vendors]);

  const products = useMemo(() => {
    const pages = infiniteProds?.pages.flatMap((p) => p.data) ?? [];
    return pages.length > 0 ? pages : (data?.products ?? []);
  }, [infiniteProds, data?.products]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/vendor-bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vendorId,
        inventoryId,
        quantityPurchased: Number(quantityPurchased) || 1,
        defectivePieces: Number(defectivePieces) || 0,
        costPrice: Number(costPrice) || 0,
        paidAmount: Number(paidAmount) || 0,
        purchaseExpense,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to create purchase bill");
      return;
    }
    toast.success(`PO ${json.data.billNumber} created & stock restocked`);
    setOpen(false);
    await queryClient.invalidateQueries({ queryKey: ["inv-vendor-bills"] });
    await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
  };

  const handlePayOrVoid = async (item: BillItem, action: "pay" | "void") => {
    const body: Record<string, unknown> = { id: item._id, action };
    if (action === "pay") {
      const amt = prompt(`Enter payment amount (remaining ₹${item.remainingAmount.toFixed(0)}):`);
      if (!amt) return;
      body.amountPaid = Number(amt);
    }
    const res = await fetch("/api/v1/inventory/vendor-bills", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Maker-Checker blocked");
      return;
    }
    toast.success(action === "void" ? "Bill voided & stock reversed" : "Payment recorded");
    await queryClient.invalidateQueries({ queryKey: ["inv-vendor-bills"] });
  };

  const columns = useMemo<ColumnDef<BillItem>[]>(
    () => [
      {
        accessorKey: "billNumber",
        header: ({ column }) => <DataTableColumnHeader column={column} title="PO / Bill" />,
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-semibold">{row.original.billNumber}</p>
            <p className="text-xs text-slate-500">{row.original.vendorName}</p>
          </div>
        ),
      },
      {
        accessorKey: "totalAmount",
        header: "Total / Paid / Due",
        cell: ({ row }) => (
          <span className="text-xs">
            ₹{row.original.totalAmount.toFixed(0)} · Paid: ₹{row.original.paidAmount.toFixed(0)} · Due: ₹
            {row.original.remainingAmount.toFixed(0)}
          </span>
        ),
      },
      {
        accessorKey: "paymentStatus",
        header: "Status",
        cell: ({ row }) => (
          <div className="flex gap-1">
            <Badge variant="outline">{row.original.paymentStatus}</Badge>
            <Badge variant="outline">{row.original.billStatus}</Badge>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions (Maker-Checker)</div>,
        cell: ({ row }) => (
          <div className="flex justify-center gap-1">
            {row.original.billStatus === "ACTIVE" && row.original.remainingAmount > 0 && (
              <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => handlePayOrVoid(row.original, "pay")}>
                Pay
              </Button>
            )}
            {row.original.billStatus === "ACTIVE" && (
              <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-600" onClick={() => handlePayOrVoid(row.original, "void")} title="Void PO">
                <XCircle className="h-3.5 w-3.5" />
              </Button>
            )}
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
            <FileText className="h-5 w-5 text-[#2874f0]" />
            Purchase Orders / Vendor Billing (L0–L5)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Auto-restocks inventory (VENDOR_BILL), logs optional Branch Expense, and enforces Maker-Checker on void/payment.
          </p>
        </div>
        <Button
          size="sm"
          className="bg-[#1e2330] text-white gap-1.5"
          onClick={() => {
            setVendorId(vendors[0]?._id ?? "");
            setInventoryId(products[0]?._id ?? "");
            setOpen(true);
          }}
        >
          <Plus className="h-4 w-4" /> New Purchase Bill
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
          searchPlaceholder="Search PO number or vendor..."
          isLoading={isLoading}
        />
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>Create Purchase Order / Vendor Bill</DialogTitle>
            <DialogDescription>Net quantity (purchased - defective) restocks inventory automatically.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Vendor</Label>
              <InfiniteScrollSelect
                value={vendorId}
                onChange={(v) => setVendorId(v)}
                placeholder="Search & select vendor"
                onSearchChange={setVendorSearch}
                isLoading={loadingVendors}
                hasNextPage={hasNextVendors}
                isFetchingNextPage={fetchingNextVendors}
                fetchNextPage={fetchNextVendors}
                options={vendors.map((v) => ({ value: v._id, label: v.vendorName }))}
                selectedLabel={vendors.find((v) => v._id === vendorId)?.vendorName}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Product</Label>
              <InfiniteScrollSelect
                value={inventoryId}
                onChange={(v) => setInventoryId(v)}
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
            <div className="grid grid-cols-4 gap-2">
              <div className="space-y-1.5"><Label className="text-xs">Qty</Label><Input type="number" min={1} value={quantityPurchased} onChange={(e) => setQuantityPurchased(e.target.value)} /></div>
              <div className="space-y-1.5"><Label className="text-xs">Defect</Label><Input type="number" min={0} value={defectivePieces} onChange={(e) => setDefectivePieces(e.target.value)} /></div>
              <div className="space-y-1.5"><Label className="text-xs">Cost ₹</Label><Input type="number" min={0} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} /></div>
              <div className="space-y-1.5"><Label className="text-xs">Paid ₹</Label><Input type="number" min={0} value={paidAmount} onChange={(e) => setPaidAmount(e.target.value)} /></div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input type="checkbox" checked={purchaseExpense} onChange={(e) => setPurchaseExpense(e.target.checked)} />
              Auto-create linked Branch Expense
            </label>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={!vendorId || !inventoryId} className="bg-[#1e2330] text-white">Create PO</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
