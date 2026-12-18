"use client";

import { useMemo, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Barcode,
  CreditCard,
  Download,
  FileText,
  Pencil,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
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

interface BillLineItem {
  inventoryItemId: string;
  productName: string;
  uniqueId: string;
  quantity: number;
  returnedQuantity: number;
  unitPrice: number;
  gstPercent: number;
  cgst: number;
  sgst: number;
  igst: number;
  lineBase: number;
  lineGst: number;
}

interface DeliveryItem {
  _id: string;
  invoiceNumber: string;
  clientId?: string | null;
  clientName: string;
  clientPhone: string;
  clientEmail: string;
  deliveryAddress: string;
  clientGSTIN: string;
  items: BillLineItem[];
  baseAmount: number;
  gstAmount: number;
  discount: number;
  installationCharges: number;
  deliveryCharges: number;
  totalAmount: number;
  paidAmount: number;
  remainingAmount: number;
  modeOfPayment: string;
  paymentStatus: "Pending" | "Partial" | "Paid" | "Refunded" | "Voided";
  deliveryStatus: "Pending" | "Dispatched" | "Delivered" | "Installed" | "Cancelled" | "Returned";
  returnStatus: string;
  replacementStatus: string;
  payments: Array<{ date: string; amount: number; mode: string; note?: string; recordedBy: string }>;
  createdById?: string;
  createdByName: string;
  createdAt: string;
}

interface ProductOption {
  _id: string;
  uniqueId: string;
  barcodeNumber: string;
  productName: string;
  sellingPrice: number;
  gstPercent: number;
  quantity: number;
}

interface ClientOption {
  _id: string;
  clientName: string;
  phone: string;
  email: string;
  billingAddress: string;
  clientGSTIN: string;
}

interface DraftRow {
  productId: string;
  quantity: number;
  unitPrice: number;
  cgst: number;
  sgst: number;
  igst: number;
}

const PAYMENT_BADGE: Record<string, string> = {
  Paid: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Partial: "bg-amber-50 text-amber-700 border-amber-200",
  Pending: "bg-rose-50 text-rose-700 border-rose-200",
  Refunded: "bg-purple-50 text-purple-700 border-purple-200",
};

export default function ProductBillingPage() {
  const queryClient = useQueryClient();

  // Table Filters
  const [paymentFilter, setPaymentFilter] = useState("ALL");
  const [deliveryFilter, setDeliveryFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  // Create Bill Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [clientGSTIN, setClientGSTIN] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [billRows, setBillRows] = useState<DraftRow[]>([
    { productId: "", quantity: 1, unitPrice: 0, cgst: 9, sgst: 9, igst: 0 },
  ]);
  const [installationCharges, setInstallationCharges] = useState("0");
  const [deliveryCharges, setDeliveryCharges] = useState("0");
  const [discountType, setDiscountType] = useState<"fixed" | "percentage">("fixed");
  const [discountVal, setDiscountVal] = useState("0");
  const [modeOfPayment, setModeOfPayment] = useState("UPI");
  const [paidStatusChoice, setPaidStatusChoice] = useState<"Paid" | "Partial" | "Pending">("Paid");
  const [paidAmountInput, setPaidAmountInput] = useState("0");
  const [saving, setSaving] = useState(false);

  // Searches for InfiniteScrollSelect
  const [prodSearch, setProdSearch] = useState("");
  const [clientSearch, setClientSearch] = useState("");

  // Action Modals
  const [payBill, setPayBill] = useState<DeliveryItem | null>(null);
  const [payAmt, setPayAmt] = useState("");
  const [payMode, setPayMode] = useState("UPI");
  const [payNote, setPayNote] = useState("");

  const [statusModalBill, setStatusModalBill] = useState<DeliveryItem | null>(null);
  const [statusTab, setStatusTab] = useState<"return" | "replace" | "cancel">("return");
  const [retItemId, setRetItemId] = useState("");
  const [retQty, setRetQty] = useState("1");
  const [retCondition, setRetCondition] = useState<"Functional" | "Defective">("Functional");
  const [retReason, setRetReason] = useState("");
  const [repNewProdId, setRepNewProdId] = useState("");
  const [cancelReason, setCancelReason] = useState("");

  const [editBill, setEditBill] = useState<DeliveryItem | null>(null);
  const [editDeliveryStatus, setEditDeliveryStatus] = useState<DeliveryItem["deliveryStatus"]>("Delivered");
  const [editAddress, setEditAddress] = useState("");

  const [invoiceBill, setInvoiceBill] = useState<DeliveryItem | null>(null);
  const [barcodeBill, setBarcodeBill] = useState<DeliveryItem | null>(null);

  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams } =
    useDataTable({ storageKey: "novacrm-inv-billing-table", initialPageSize: 10 });

  const { data: billingData, isLoading } = useQuery<{
    data: DeliveryItem[];
    meta: { total: number };
    stats: {
      totalBills: number;
      totalRevenue: number;
      totalCollected: number;
      totalPending: number;
    };
    products: ProductOption[];
    clients: ClientOption[];
    actorId: string;
  }>({
    queryKey: ["inv-billing", apiParams, paymentFilter, deliveryFilter, fromDate, toDate],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        paymentStatus: paymentFilter,
        deliveryStatus: deliveryFilter,
        ...(fromDate ? { fromDate } : {}),
        ...(toDate ? { toDate } : {}),
      });
      const res = await fetch(`/api/v1/inventory/billing?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load billing");
      return res.json();
    },
  });

  const {
    data: infiniteProducts,
    isLoading: loadingProds,
    hasNextPage: hasNextProds,
    isFetchingNextPage: fetchingNextProds,
    fetchNextPage: fetchNextProds,
  } = useInfiniteQuery<{ data: ProductOption[]; meta: { total: number } }>({
    queryKey: ["inv-products-infinite", prodSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({ page: String(pageParam), limit: "20", search: prodSearch });
      const res = await fetch(`/api/v1/inventory/products?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load products");
      return res.json();
    },
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((s, p) => s + p.data.length, 0);
      return loaded < (last.meta?.total ?? 0) ? all.length + 1 : undefined;
    },
  });

  const {
    data: infiniteClients,
    isLoading: loadingClients,
    hasNextPage: hasNextClients,
    isFetchingNextPage: fetchingNextClients,
    fetchNextPage: fetchNextClients,
  } = useInfiniteQuery<{ data: ClientOption[]; meta: { total: number } }>({
    queryKey: ["inv-clients-infinite", clientSearch],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const qs = new URLSearchParams({
        kind: "client",
        page: String(pageParam),
        limit: "20",
        search: clientSearch,
      });
      const res = await fetch(`/api/v1/inventory/partners?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load clients");
      return res.json();
    },
    getNextPageParam: (last, all) => {
      const loaded = all.reduce((s, p) => s + p.data.length, 0);
      return loaded < (last.meta?.total ?? 0) ? all.length + 1 : undefined;
    },
  });

  const rows = billingData?.data ?? [];
  const total = billingData?.meta?.total ?? 0;
  const stats = billingData?.stats ?? {
    totalBills: 0,
    totalRevenue: 0,
    totalCollected: 0,
    totalPending: 0,
  };
  const actorId = billingData?.actorId ?? "";

  const products = useMemo(() => {
    const pages = infiniteProducts?.pages.flatMap((p) => p.data) ?? [];
    return pages.length > 0 ? pages : (billingData?.products ?? []);
  }, [infiniteProducts, billingData?.products]);

  const clients = useMemo(() => {
    const pages = infiniteClients?.pages.flatMap((p) => p.data) ?? [];
    return pages.length > 0 ? pages : (billingData?.clients ?? []);
  }, [infiniteClients, billingData?.clients]);

  // Live Bill Totals
  const totals = useMemo(() => {
    let base = 0;
    let gst = 0;
    for (const r of billRows) {
      const lineBase = (Number(r.unitPrice) || 0) * Math.max(1, Number(r.quantity) || 1);
      const gstPct = (Number(r.cgst) || 0) + (Number(r.sgst) || 0) + (Number(r.igst) || 0);
      base += lineBase;
      gst += (lineBase * gstPct) / 100;
    }
    const inst = Math.max(0, Number(installationCharges) || 0);
    const deliv = Math.max(0, Number(deliveryCharges) || 0);
    const rawDisc = Math.max(0, Number(discountVal) || 0);
    const disc =
      discountType === "percentage"
        ? Math.min(base + gst, ((base + gst) * Math.min(100, rawDisc)) / 100)
        : rawDisc;
    const netTotal = Math.max(0, base + gst + inst + deliv - disc);
    return { base, gst, disc, netTotal };
  }, [billRows, installationCharges, deliveryCharges, discountType, discountVal]);

  const handleBarcodeLookup = async () => {
    if (!barcodeInput.trim()) return;
    const res = await fetch(
      `/api/v1/inventory/billing?scanBarcode=${encodeURIComponent(barcodeInput.trim())}`
    );
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Barcode not found");
      return;
    }
    const p: ProductOption = json.data;
    if (billRows.some((r) => r.productId === p._id)) {
      toast.error("Product already added in bill");
      return;
    }
    setBillRows((prev) => {
      const emptyIdx = prev.findIndex((r) => !r.productId);
      const newRow: DraftRow = {
        productId: p._id,
        quantity: 1,
        unitPrice: p.sellingPrice,
        cgst: (p.gstPercent || 18) / 2,
        sgst: (p.gstPercent || 18) / 2,
        igst: 0,
      };
      if (emptyIdx >= 0) {
        const copy = [...prev];
        copy[emptyIdx] = newRow;
        return copy;
      }
      return [...prev, newRow];
    });
    setBarcodeInput("");
    toast.success(`Added ${p.productName}`);
  };

  const handleCreateBill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (discountType === "percentage" && Number(discountVal) > 100) {
      toast.error("Percentage discount cannot exceed 100%");
      return;
    }
    const validItems = billRows.filter((r) => r.productId);
    if (!clientName.trim() || validItems.length === 0) {
      toast.error("Client name and at least one product are required");
      return;
    }
    const paid =
      paidStatusChoice === "Paid"
        ? totals.netTotal
        : paidStatusChoice === "Pending"
          ? 0
          : Math.min(totals.netTotal, Math.max(0, Number(paidAmountInput) || 0));

    setSaving(true);
    try {
      const res = await fetch("/api/v1/inventory/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          clientId: selectedClientId || null,
          clientName: clientName.trim(),
          clientPhone,
          clientEmail,
          deliveryAddress,
          clientGSTIN,
          items: validItems,
          installationCharges: Number(installationCharges) || 0,
          deliveryCharges: Number(deliveryCharges) || 0,
          discountType,
          discount: Number(discountVal) || 0,
          modeOfPayment,
          paidAmount: paid,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to create bill");
        return;
      }
      toast.success(`Bill ${json.data.invoiceNumber} created`);
      setCreateOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inv-billing"] });
      await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payBill) return;
    const res = await fetch("/api/v1/inventory/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "record_payment",
        id: payBill._id,
        amount: Number(payAmt) || 0,
        mode: payMode,
        note: payNote,
      }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Payment failed");
      return;
    }
    toast.success("Installment payment recorded");
    setPayBill(null);
    await queryClient.invalidateQueries({ queryKey: ["inv-billing"] });
  };

  const handleStatusAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!statusModalBill) return;
    const payload: Record<string, unknown> = {
      kind: statusTab,
      id: statusModalBill._id,
    };
    if (statusTab === "return") {
      payload.inventoryItemId = retItemId;
      payload.quantity = Number(retQty) || 1;
      payload.condition = retCondition;
      payload.reason = retReason;
    } else if (statusTab === "replace") {
      payload.oldInventoryId = retItemId;
      payload.newInventoryId = repNewProdId;
      payload.replaceQty = Number(retQty) || 1;
      payload.condition = retCondition;
      payload.reason = retReason;
    } else {
      payload.reason = cancelReason;
    }

    const res = await fetch("/api/v1/inventory/billing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Action blocked");
      return;
    }
    toast.success(`Bill ${statusTab} completed`);
    setStatusModalBill(null);
    await queryClient.invalidateQueries({ queryKey: ["inv-billing"] });
    await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
  };

  const handleEditDelivery = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editBill) return;
    const res = await fetch("/api/v1/inventory/billing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: editBill._id,
        deliveryStatus: editDeliveryStatus,
        deliveryAddress: editAddress,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to update delivery");
      return;
    }
    toast.success("Delivery updated");
    setEditBill(null);
    await queryClient.invalidateQueries({ queryKey: ["inv-billing"] });
  };

  const columns = useMemo<ColumnDef<DeliveryItem>[]>(
    () => [
      {
        accessorKey: "invoiceNumber",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Invoice & Client" />,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <button
              type="button"
              onClick={() => setInvoiceBill(row.original)}
              className="text-sm font-semibold text-[#2874f0] hover:underline"
            >
              {row.original.invoiceNumber}
            </button>
            <p className="text-xs text-slate-600">
              {row.original.clientName} {row.original.clientPhone ? `(${row.original.clientPhone})` : ""}
            </p>
          </div>
        ),
      },
      {
        id: "items",
        header: "Products",
        cell: ({ row }) => (
          <span className="text-xs text-slate-700">
            {row.original.items?.map((i) => `${i.productName} ×${i.quantity}`).join(", ") || "—"}
          </span>
        ),
      },
      {
        accessorKey: "totalAmount",
        header: "Financials (Total / Paid / Due)",
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <p>
              <strong>₹{row.original.totalAmount.toFixed(0)}</strong> · Paid: ₹
              {row.original.paidAmount.toFixed(0)}
            </p>
            {row.original.remainingAmount > 0 && (
              <p className="text-rose-600 font-medium">
                Due: ₹{row.original.remainingAmount.toFixed(0)}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "paymentStatus",
        header: "Status",
        cell: ({ row }) => (
          <div className="flex flex-col gap-1">
            <Badge variant="outline" className={`w-fit text-[11px] ${PAYMENT_BADGE[row.original.paymentStatus] ?? ""}`}>
              {row.original.paymentStatus}
            </Badge>
            <span className="text-[11px] text-slate-500">
              {row.original.deliveryStatus}
              {row.original.returnStatus && row.original.returnStatus !== "None"
                ? ` · ${row.original.returnStatus}`
                : ""}
              {row.original.replacementStatus && row.original.replacementStatus !== "None"
                ? ` · ${row.original.replacementStatus}`
                : ""}
            </span>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => {
          const isCreator = row.original.createdById === actorId;
          return (
            <div className="flex items-center justify-center gap-1">
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-slate-600"
                onClick={() => setInvoiceBill(row.original)}
                title="View GST Invoice"
              >
                <Printer className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-slate-600"
                onClick={() => setBarcodeBill(row.original)}
                title="Barcode & Label"
              >
                <Barcode className="h-3.5 w-3.5" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-7 w-7 text-slate-600"
                onClick={() => {
                  setEditBill(row.original);
                  setEditDeliveryStatus(row.original.deliveryStatus);
                  setEditAddress(row.original.deliveryAddress ?? "");
                }}
                title="Edit Delivery Status"
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
              {!isCreator && row.original.remainingAmount > 0 && row.original.deliveryStatus !== "Cancelled" && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-emerald-600 hover:bg-emerald-50"
                  onClick={() => {
                    setPayBill(row.original);
                    setPayAmt(String(row.original.remainingAmount));
                    setPayNote("");
                  }}
                  title="Add Payment (Maker-Checker)"
                >
                  <CreditCard className="h-3.5 w-3.5" />
                </Button>
              )}
              {!isCreator && row.original.deliveryStatus !== "Cancelled" && (
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-amber-600 hover:bg-amber-50"
                  onClick={() => {
                    setStatusModalBill(row.original);
                    setStatusTab("return");
                    setRetItemId(row.original.items?.[0]?.inventoryItemId ?? "");
                    setRetQty("1");
                    setRepNewProdId("");
                    setRetReason("");
                    setCancelReason("");
                  }}
                  title="Return / Replace / Cancel (Maker-Checker)"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [actorId]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Receipt className="h-5 w-5 text-[#2874f0]" />
            Product Billing &amp; Deliveries
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Multi-item GST invoicing, barcode scan, atomic stock deduction, and Maker-Checker guarded payments, returns &amp; replacements.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToCsv(
                "product-billing.csv",
                ["Invoice", "Client", "Phone", "Total", "Paid", "Due", "Payment", "Delivery"],
                rows.map((r) => [
                  r.invoiceNumber,
                  r.clientName,
                  r.clientPhone,
                  r.totalAmount,
                  r.paidAmount,
                  r.remainingAmount,
                  r.paymentStatus,
                  r.deliveryStatus,
                ])
              )
            }
          >
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToPdf(
                "Product Billing Report",
                "product-billing.pdf",
                ["Invoice", "Client", "Total", "Paid", "Due", "Payment", "Delivery"],
                rows.map((r) => [
                  r.invoiceNumber,
                  r.clientName,
                  `Rs.${r.totalAmount.toFixed(0)}`,
                  `Rs.${r.paidAmount.toFixed(0)}`,
                  `Rs.${r.remainingAmount.toFixed(0)}`,
                  r.paymentStatus,
                  r.deliveryStatus,
                ])
              )
            }
          >
            <FileText className="h-4 w-4" /> PDF
          </Button>
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] text-white"
            onClick={() => {
              setSelectedClientId("");
              setClientName("");
              setClientPhone("");
              setClientEmail("");
              setDeliveryAddress("");
              setClientGSTIN("");
              setBillRows([
                { productId: "", quantity: 1, unitPrice: 0, cgst: 9, sgst: 9, igst: 0 },
              ]);
              setInstallationCharges("0");
              setDeliveryCharges("0");
              setDiscountVal("0");
              setCreateOpen(true);
            }}
          >
            <Plus className="h-4 w-4" /> Add Bill
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Total Bills</p>
          <p className="text-2xl font-bold mt-1">{stats.totalBills}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-slate-500">Total Sales</p>
          <p className="text-2xl font-bold mt-1">₹{stats.totalRevenue.toFixed(0)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-emerald-600">Collected</p>
          <p className="text-2xl font-bold mt-1">₹{stats.totalCollected.toFixed(0)}</p>
        </div>
        <div className="rounded-xl border bg-white p-4">
          <p className="text-xs text-rose-600">Pending Dues</p>
          <p className="text-2xl font-bold mt-1">₹{stats.totalPending.toFixed(0)}</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl border bg-white p-3">
        <Select value={paymentFilter} onValueChange={(v) => setPaymentFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[155px] h-9 text-xs">
            <SelectValue>{paymentFilter === "ALL" ? "All Payments" : paymentFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Payments</SelectItem>
            <SelectItem value="Paid">Paid</SelectItem>
            <SelectItem value="Partial">Partial</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Refunded">Refunded</SelectItem>
          </SelectContent>
        </Select>

        <Select value={deliveryFilter} onValueChange={(v) => setDeliveryFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[155px] h-9 text-xs">
            <SelectValue>{deliveryFilter === "ALL" ? "All Deliveries" : deliveryFilter}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Deliveries</SelectItem>
            <SelectItem value="Delivered">Delivered</SelectItem>
            <SelectItem value="Pending">Pending</SelectItem>
            <SelectItem value="Dispatched">Dispatched</SelectItem>
            <SelectItem value="Installed">Installed</SelectItem>
            <SelectItem value="Returned">Returned</SelectItem>
            <SelectItem value="Cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>

        <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="w-[145px] h-9 text-xs" />
        <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="w-[145px] h-9 text-xs" />

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-9 text-xs ml-auto"
          onClick={() => {
            setPaymentFilter("ALL");
            setDeliveryFilter("ALL");
            setFromDate("");
            setToDate("");
          }}
        >
          Clear Filters
        </Button>
      </div>

      {/* DataTable */}
      <div className="rounded-xl border bg-white p-4">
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
          searchPlaceholder="Search invoice number, client name, or phone..."
          isLoading={isLoading}
        />
      </div>

      {/* Create Multi-Product Bill Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[740px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Product Bill</DialogTitle>
            <DialogDescription>
              Select client (or enter walk-in), scan barcodes or add products, and compute CGST/SGST/IGST.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreateBill} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs">Select Existing Client (Optional)</Label>
                <InfiniteScrollSelect
                  value={selectedClientId}
                  onChange={(id) => {
                    setSelectedClientId(id);
                    const c = clients.find((x) => x._id === id);
                    if (c) {
                      setClientName(c.clientName);
                      setClientPhone(c.phone);
                      setClientEmail(c.email);
                      setDeliveryAddress(c.billingAddress);
                      setClientGSTIN(c.clientGSTIN);
                    }
                  }}
                  placeholder="Search saved client..."
                  onSearchChange={setClientSearch}
                  isLoading={loadingClients}
                  hasNextPage={hasNextClients}
                  isFetchingNextPage={fetchingNextClients}
                  fetchNextPage={fetchNextClients}
                  options={clients.map((c) => ({
                    value: c._id,
                    label: `${c.clientName} (${c.phone || "No phone"})`,
                  }))}
                  selectedLabel={clients.find((c) => c._id === selectedClientId)?.clientName}
                />
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1.5">
                  <Label className="text-xs">Scan Barcode / SKU</Label>
                  <Input
                    value={barcodeInput}
                    onChange={(e) => setBarcodeInput(e.target.value)}
                    placeholder="6-digit barcode or SKU"
                  />
                </div>
                <Button type="button" variant="outline" onClick={handleBarcodeLookup} className="gap-1">
                  <Barcode className="h-4 w-4" /> Scan
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Client Name *</Label>
                <Input value={clientName} onChange={(e) => setClientName(e.target.value)} required className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Phone</Label>
                <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Email</Label>
                <Input value={clientEmail} onChange={(e) => setClientEmail(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">GSTIN</Label>
                <Input value={clientGSTIN} onChange={(e) => setClientGSTIN(e.target.value)} className="h-8 text-xs" />
              </div>
            </div>

            {/* Product Rows */}
            <div className="space-y-2 rounded-lg border p-3 bg-slate-50">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Products</Label>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-xs gap-1"
                  onClick={() =>
                    setBillRows((p) => [
                      ...p,
                      { productId: "", quantity: 1, unitPrice: 0, cgst: 9, sgst: 9, igst: 0 },
                    ])
                  }
                >
                  <Plus className="h-3 w-3" /> Add Row
                </Button>
              </div>

              {billRows.map((row, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2 items-end bg-white p-2 rounded border">
                  <div className="col-span-5">
                    <Label className="text-[11px]">Product</Label>
                    <InfiniteScrollSelect
                      value={row.productId}
                      onChange={(pid) => {
                        if (billRows.some((r, i) => i !== idx && r.productId === pid)) {
                          toast.error("Duplicate product not allowed");
                          return;
                        }
                        const prod = products.find((p) => p._id === pid);
                        setBillRows((prev) =>
                          prev.map((r, i) =>
                            i === idx
                              ? {
                                  ...r,
                                  productId: pid,
                                  unitPrice: prod?.sellingPrice ?? 0,
                                  cgst: (prod?.gstPercent ?? 18) / 2,
                                  sgst: (prod?.gstPercent ?? 18) / 2,
                                  igst: 0,
                                }
                              : r
                          )
                        );
                      }}
                      placeholder="Select product"
                      onSearchChange={setProdSearch}
                      isLoading={loadingProds}
                      hasNextPage={hasNextProds}
                      isFetchingNextPage={fetchingNextProds}
                      fetchNextPage={fetchNextProds}
                      options={products.map((p) => ({
                        value: p._id,
                        label: `${p.productName} (${p.quantity} pcs · ₹${p.sellingPrice})`,
                      }))}
                      selectedLabel={products.find((p) => p._id === row.productId)?.productName}
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-[11px]">Qty</Label>
                    <Input
                      type="number"
                      min={1}
                      value={row.quantity}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((r, i) => (i === idx ? { ...r, quantity: Number(e.target.value) || 1 } : r))
                        )
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-[11px]">Price ₹</Label>
                    <Input
                      type="number"
                      min={0}
                      value={row.unitPrice}
                      onChange={(e) =>
                        setBillRows((p) =>
                          p.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r))
                        )
                      }
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-2">
                    <Label className="text-[11px]">GST %</Label>
                    <Input
                      type="number"
                      min={0}
                      value={row.cgst + row.sgst + row.igst}
                      onChange={(e) => {
                        const g = Number(e.target.value) || 0;
                        setBillRows((p) =>
                          p.map((r, i) => (i === idx ? { ...r, cgst: g / 2, sgst: g / 2, igst: 0 } : r))
                        );
                      }}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="col-span-1 flex justify-end">
                    {billRows.length > 1 && (
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-rose-600"
                        onClick={() => setBillRows((p) => p.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Charges & Payment */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              <div className="space-y-1">
                <Label className="text-xs">Install ₹</Label>
                <Input type="number" min={0} value={installationCharges} onChange={(e) => setInstallationCharges(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Delivery ₹</Label>
                <Input type="number" min={0} value={deliveryCharges} onChange={(e) => setDeliveryCharges(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Discount Type</Label>
                <Select value={discountType} onValueChange={(v) => setDiscountType(v as "fixed" | "percentage")}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fixed ₹</SelectItem>
                    <SelectItem value="percentage">Percent %</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Discount</Label>
                <Input type="number" min={0} value={discountVal} onChange={(e) => setDiscountVal(e.target.value)} className="h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Payment Mode</Label>
                <Select value={modeOfPayment} onValueChange={(v) => setModeOfPayment(v ?? "UPI")}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="UPI">UPI</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                    <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 items-end">
              <div className="space-y-1">
                <Label className="text-xs">Payment Status</Label>
                <Select value={paidStatusChoice} onValueChange={(v) => setPaidStatusChoice(v as "Paid" | "Partial" | "Pending")}>
                  <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Paid">Paid (Full)</SelectItem>
                    <SelectItem value="Partial">Partial</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {paidStatusChoice === "Partial" && (
                <div className="space-y-1">
                  <Label className="text-xs">Paid Amount ₹</Label>
                  <Input type="number" min={1} value={paidAmountInput} onChange={(e) => setPaidAmountInput(e.target.value)} className="h-8 text-xs" />
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-slate-50 p-3 flex flex-wrap items-center justify-between text-xs">
              <span>
                Base: ₹{totals.base.toFixed(0)} · GST: ₹{totals.gst.toFixed(0)} · Disc: -₹{totals.disc.toFixed(0)}
              </span>
              <strong className="text-sm text-slate-900">Net Total: ₹{totals.netTotal.toFixed(0)}</strong>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
              <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
                {saving ? "Generating..." : "Generate Bill"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Pending Payment Modal */}
      <Dialog open={Boolean(payBill)} onOpenChange={(o) => !o && setPayBill(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Record Installment — {payBill?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              Remaining Balance: ₹{payBill?.remainingAmount.toFixed(2)} (Maker-Checker enforced)
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleRecordPayment} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Amount ₹</Label>
              <Input type="number" min={1} max={payBill?.remainingAmount} value={payAmt} onChange={(e) => setPayAmt(e.target.value)} required />
            </div>
            <div className="space-y-1.5">
              <Label>Mode</Label>
              <Select value={payMode} onValueChange={(v) => setPayMode(v ?? "UPI")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="UPI">UPI</SelectItem>
                  <SelectItem value="Cash">Cash</SelectItem>
                  <SelectItem value="Card">Card</SelectItem>
                  <SelectItem value="Bank Transfer">Bank Transfer</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Note</Label>
              <Input value={payNote} onChange={(e) => setPayNote(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPayBill(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Record Payment</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Return / Replace / Cancel Modal (3 Tabs) */}
      <Dialog open={Boolean(statusModalBill)} onOpenChange={(o) => !o && setStatusModalBill(null)}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Manage Bill — {statusModalBill?.invoiceNumber}</DialogTitle>
            <DialogDescription>Maker-Checker guarded Return, Replace, or Cancel.</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-lg bg-slate-100 border">
            {(["return", "replace", "cancel"] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setStatusTab(t)}
                className={`py-1.5 rounded text-xs font-semibold capitalize ${statusTab === t ? "bg-[#1e2330] text-white" : "text-slate-600"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <form onSubmit={handleStatusAction} className="space-y-3">
            {statusTab !== "cancel" ? (
              <>
                <div className="space-y-1.5">
                  <Label className="text-xs">Bill Item</Label>
                  <Select value={retItemId} onValueChange={(v) => setRetItemId(v ?? "")}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {(statusModalBill?.items ?? []).map((i) => (
                        <SelectItem key={i.inventoryItemId} value={i.inventoryItemId}>
                          {i.productName} (Max: {i.quantity - (i.returnedQuantity || 0)})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                {statusTab === "replace" && (
                  <div className="space-y-1.5">
                    <Label className="text-xs">Replacement Product</Label>
                    <InfiniteScrollSelect
                      value={repNewProdId}
                      onChange={setRepNewProdId}
                      placeholder="Select replacement product"
                      onSearchChange={setProdSearch}
                      isLoading={loadingProds}
                      hasNextPage={hasNextProds}
                      isFetchingNextPage={fetchingNextProds}
                      fetchNextPage={fetchNextProds}
                      options={products.map((p) => ({
                        value: p._id,
                        label: `${p.productName} (${p.quantity} pcs · ₹${p.sellingPrice})`,
                      }))}
                      selectedLabel={products.find((p) => p._id === repNewProdId)?.productName}
                    />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Quantity</Label>
                    <Input type="number" min={1} value={retQty} onChange={(e) => setRetQty(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Condition</Label>
                    <Select value={retCondition} onValueChange={(v) => setRetCondition(v as "Functional" | "Defective")}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Functional">Functional (Restock)</SelectItem>
                        <SelectItem value="Defective">Defective (Quarantine)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Reason</Label>
                  <Input value={retReason} onChange={(e) => setRetReason(e.target.value)} />
                </div>
              </>
            ) : (
              <div className="space-y-1.5">
                <Label className="text-xs">Cancellation Reason</Label>
                <Input value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} required />
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStatusModalBill(null)}>Close</Button>
              <Button type="submit" className="bg-[#1e2330] text-white capitalize">Confirm {statusTab}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Delivery Status & Address Modal */}
      <Dialog open={Boolean(editBill)} onOpenChange={(o) => !o && setEditBill(null)}>
        <DialogContent className="sm:max-w-[420px]">
          <DialogHeader>
            <DialogTitle>Edit Delivery — {editBill?.invoiceNumber}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditDelivery} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Delivery Status</Label>
              <Select value={editDeliveryStatus} onValueChange={(v) => setEditDeliveryStatus(v as DeliveryItem["deliveryStatus"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Pending">Pending</SelectItem>
                  <SelectItem value="Dispatched">Dispatched</SelectItem>
                  <SelectItem value="Delivered">Delivered</SelectItem>
                  <SelectItem value="Installed">Installed</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Delivery Address</Label>
              <Input value={editAddress} onChange={(e) => setEditAddress(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditBill(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Save</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* GST Tax Invoice Modal (SendBill) */}
      <Dialog open={Boolean(invoiceBill)} onOpenChange={(o) => !o && setInvoiceBill(null)}>
        <DialogContent className="sm:max-w-[580px]">
          <DialogHeader>
            <DialogTitle>Tax Invoice — {invoiceBill?.invoiceNumber}</DialogTitle>
            <DialogDescription>
              {invoiceBill?.clientName} · {invoiceBill?.clientPhone} {invoiceBill?.clientGSTIN ? `· GSTIN: ${invoiceBill.clientGSTIN}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <table className="w-full border text-left">
              <thead className="bg-slate-50 border-b">
                <tr>
                  <th className="p-2">Item</th>
                  <th className="p-2">Qty</th>
                  <th className="p-2">Price</th>
                  <th className="p-2">GST</th>
                  <th className="p-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {(invoiceBill?.items ?? []).map((it, i) => (
                  <tr key={i}>
                    <td className="p-2 font-medium">{it.productName}</td>
                    <td className="p-2">{it.quantity}</td>
                    <td className="p-2">₹{it.unitPrice}</td>
                    <td className="p-2">{it.gstPercent}%</td>
                    <td className="p-2 text-right">₹{(it.lineBase + it.lineGst).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="rounded-lg border p-3 space-y-1">
              <div className="flex justify-between"><span>Base + GST:</span><span>₹{((invoiceBill?.baseAmount ?? 0) + (invoiceBill?.gstAmount ?? 0)).toFixed(2)}</span></div>
              <div className="flex justify-between"><span>Install + Delivery:</span><span>₹{((invoiceBill?.installationCharges ?? 0) + (invoiceBill?.deliveryCharges ?? 0)).toFixed(2)}</span></div>
              <div className="flex justify-between"><span>Discount:</span><span>-₹{(invoiceBill?.discount ?? 0).toFixed(2)}</span></div>
              <div className="flex justify-between font-bold text-sm border-t pt-1"><span>Grand Total:</span><span>₹{(invoiceBill?.totalAmount ?? 0).toFixed(2)}</span></div>
              <div className="flex justify-between text-emerald-700"><span>Paid:</span><span>₹{(invoiceBill?.paidAmount ?? 0).toFixed(2)}</span></div>
              <div className="flex justify-between text-rose-600 font-semibold"><span>Remaining Due:</span><span>₹{(invoiceBill?.remainingAmount ?? 0).toFixed(2)}</span></div>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setInvoiceBill(null)}>Close</Button>
            <Button type="button" className="bg-[#1e2330] text-white" onClick={() => window.print()}>Print Invoice</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Barcode & Shipping Label Modal */}
      <Dialog open={Boolean(barcodeBill)} onOpenChange={(o) => !o && setBarcodeBill(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Shipping Label — {barcodeBill?.invoiceNumber}</DialogTitle>
          </DialogHeader>
          <div className="rounded-lg border-2 border-dashed p-5 text-center space-y-2">
            <p className="text-xs font-semibold">{barcodeBill?.clientName}</p>
            <p className="text-xl font-mono font-bold tracking-widest">*{barcodeBill?.invoiceNumber}*</p>
            <p className="text-xs text-slate-600">{barcodeBill?.deliveryAddress || barcodeBill?.clientPhone}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBarcodeBill(null)}>Close</Button>
            <Button type="button" className="bg-[#1e2330] text-white" onClick={() => window.print()}>Print Label</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
