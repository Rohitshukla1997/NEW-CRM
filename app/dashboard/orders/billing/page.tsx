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

interface DeptHeadOption {
  id: string;
  name: string;
  department: string;
  orgUnitId: string;
  orgUnitName: string;
}

interface DraftRow {
  productId: string;
  productName: string;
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

  // Create Bill Modal (POS Billing Counter layout)
  const [createOpen, setCreateOpen] = useState(false);
  const [counterTab, setCounterTab] = useState<"scanner" | "select">("scanner");
  const [clientInputMethod, setClientInputMethod] = useState<"manual" | "existing">("manual");
  const [selectedDeptHeadId, setSelectedDeptHeadId] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const [selectedClientId, setSelectedClientId] = useState("");
  const [clientName, setClientName] = useState("");
  const [clientPhone, setClientPhone] = useState("");
  const [clientEmail, setClientEmail] = useState("");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [orderDate, setOrderDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [clientGSTIN, setClientGSTIN] = useState("");
  const [clientGSTName, setClientGSTName] = useState("");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [pickerProductId, setPickerProductId] = useState("");
  const [billRows, setBillRows] = useState<DraftRow[]>([]);
  const [orderPlatform, setOrderPlatform] = useState<"Offline" | "Online" | "Shopify">("Offline");
  const [discountType, setDiscountType] = useState<"fixed" | "percentage">("fixed");
  const [discountVal, setDiscountVal] = useState("0");
  const [modeOfPayment, setModeOfPayment] = useState("UPI");
  const [paidStatusChoice, setPaidStatusChoice] = useState<"Paid" | "Partial" | "Pending">("Pending");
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
    departmentHeads: DeptHeadOption[];
    actorId: string;
    actorLevel: number;
    actorDepartment: string;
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
  const actorLevel = billingData?.actorLevel ?? 7;
  const actorDepartment = billingData?.actorDepartment ?? "SALES";
  const departmentHeads = billingData?.departmentHeads ?? [];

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
    const rawDisc = Math.max(0, Number(discountVal) || 0);
    const disc =
      discountType === "percentage"
        ? Math.min(base + gst, ((base + gst) * Math.min(100, rawDisc)) / 100)
        : rawDisc;
    const subtotal = base + gst;
    const netTotal = Math.max(0, subtotal - disc);
    const paid =
      paidStatusChoice === "Paid"
        ? netTotal
        : paidStatusChoice === "Pending"
          ? Number(paidAmountInput) || 0
          : Math.min(netTotal, Math.max(0, Number(paidAmountInput) || 0));
    const remaining = Math.max(0, netTotal - paid);
    const pctPaid = netTotal > 0 ? Math.min(100, (paid / netTotal) * 100) : 0;
    return { base, gst, subtotal, disc, netTotal, paid, remaining, pctPaid };
  }, [billRows, discountType, discountVal, paidStatusChoice, paidAmountInput]);

  const addProductToCart = (p: ProductOption) => {
    if (billRows.some((r) => r.productId === p._id)) {
      toast.error("Product already added in bill");
      return;
    }
    setBillRows((prev) => [
      ...prev,
      {
        productId: p._id,
        productName: p.productName,
        quantity: 1,
        unitPrice: p.sellingPrice,
        cgst: (p.gstPercent || 18) / 2,
        sgst: (p.gstPercent || 18) / 2,
        igst: 0,
      },
    ]);
  };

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
    addProductToCart(p);
    setBarcodeInput("");
    toast.success(`Added ${p.productName}`);
  };

  const submitBillOrder = async (printAfter: boolean) => {
    if (actorLevel <= 3 && !selectedDeptHeadId) {
      toast.error("Please select a Department");
      return;
    }
    if (discountType === "percentage" && Number(discountVal) > 100) {
      toast.error("Percentage discount cannot exceed 100%");
      return;
    }
    if (!clientName.trim() || billRows.length === 0) {
      toast.error("Client name and at least one product are required");
      return;
    }

    setSaving(true);
    try {
      const chosenDept = departmentHeads.find((d) => d.id === selectedDeptHeadId);
      const res = await fetch("/api/v1/inventory/billing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          departmentHeadId: actorLevel <= 3 ? selectedDeptHeadId : null,
          department: chosenDept?.department || actorDepartment,
          clientId: selectedClientId || null,
          clientName: clientName.trim(),
          clientPhone,
          clientEmail,
          deliveryAddress,
          deliveryDate: orderDate,
          clientGSTIN,
          items: billRows,
          discountType,
          discount: Number(discountVal) || 0,
          modeOfPayment,
          paidAmount: totals.paid,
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
      if (printAfter && json.data) {
        setInvoiceBill(json.data);
      }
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
              setCounterTab("scanner");
              setClientInputMethod("manual");
              setSelectedDeptHeadId("");
              setSelectedClientId("");
              setClientName("");
              setClientPhone("");
              setClientEmail("");
              setDeliveryAddress("");
              setClientGSTIN("");
              setClientGSTName("");
              setBillRows([]);
              setDiscountVal("0");
              setPaidStatusChoice("Pending");
              setPaidAmountInput("0");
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

      {/* Add New Product Details (POS Billing Counter + Order Information + Payment Section) */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[1080px] max-h-[92vh] overflow-y-auto p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold">Add New product details</DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left 8 Columns: Billing Counter + Order Information */}
            <div className="lg:col-span-8 space-y-4">
              {/* Billing Counter */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-blue-700 flex items-center gap-1.5">
                      <Barcode className="h-4 w-4" /> Billing Counter
                    </span>
                    <div className="inline-flex rounded-md border border-slate-200 p-0.5 bg-slate-50">
                      <button
                        type="button"
                        onClick={() => setCounterTab("scanner")}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                          counterTab === "scanner"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Barcode Scanner
                      </button>
                      <button
                        type="button"
                        onClick={() => setCounterTab("select")}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition ${
                          counterTab === "select"
                            ? "bg-indigo-600 text-white"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        Select Product
                      </button>
                    </div>
                    <Badge className="bg-emerald-600 text-white text-[10px]">
                      Scanner Active
                    </Badge>
                  </div>
                  <Badge variant="outline" className="bg-slate-800 text-white border-slate-800 text-xs">
                    {billRows.length} items
                  </Badge>
                </div>

                {counterTab === "scanner" ? (
                  <div className="flex items-center gap-2">
                    <Input
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleBarcodeLookup();
                        }
                      }}
                      placeholder="Scan barcode here..."
                      className="h-10 border-indigo-400 focus-visible:ring-indigo-500"
                    />
                    <Button type="button" variant="outline" onClick={handleBarcodeLookup}>
                      Scan
                    </Button>
                    <Button type="button" variant="outline" onClick={() => setBarcodeInput("")}>
                      Clear
                    </Button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="flex-1">
                      <InfiniteScrollSelect
                        value={pickerProductId}
                        onChange={(pid) => {
                          setPickerProductId(pid);
                          const p = products.find((x) => x._id === pid);
                          if (p) addProductToCart(p);
                        }}
                        placeholder="Search & select product..."
                        onSearchChange={setProdSearch}
                        isLoading={loadingProds}
                        hasNextPage={hasNextProds}
                        isFetchingNextPage={fetchingNextProds}
                        fetchNextPage={fetchNextProds}
                        options={products.map((p) => ({
                          value: p._id,
                          label: `${p.productName} (${p.quantity} pcs · ₹${p.sellingPrice})`,
                        }))}
                        selectedLabel={products.find((p) => p._id === pickerProductId)?.productName}
                      />
                    </div>
                  </div>
                )}

                <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 flex items-center justify-between text-xs text-slate-600">
                  <span>
                    # Items: <strong className="text-slate-900">{billRows.length}</strong> &nbsp; ₹ Value:{" "}
                    <strong className="text-slate-900">₹{totals.base.toFixed(2)}</strong>
                  </span>
                  <span className="text-emerald-600 font-medium">Scanner ready</span>
                </div>

                {billRows.length === 0 ? (
                  <div className="rounded-lg bg-slate-100/80 border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 space-y-1">
                    <p className="font-semibold text-slate-700">No items scanned</p>
                    <p>Scan a product barcode or switch to Select Product to start billing</p>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[210px] overflow-y-auto">
                    {billRows.map((row, idx) => (
                      <div key={row.productId} className="grid grid-cols-12 gap-2 items-center rounded-lg border p-2 text-xs bg-white">
                        <div className="col-span-5 font-semibold text-slate-900 truncate">
                          {row.productName}
                        </div>
                        <div className="col-span-2">
                          <Input
                            type="number"
                            min={1}
                            value={row.quantity}
                            onChange={(e) =>
                              setBillRows((p) =>
                                p.map((r, i) => (i === idx ? { ...r, quantity: Math.max(1, Number(e.target.value) || 1) } : r))
                              )
                            }
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="col-span-2">
                          <Input
                            type="number"
                            min={0}
                            value={row.unitPrice}
                            onChange={(e) =>
                              setBillRows((p) =>
                                p.map((r, i) => (i === idx ? { ...r, unitPrice: Number(e.target.value) || 0 } : r))
                              )
                            }
                            className="h-7 text-xs"
                          />
                        </div>
                        <div className="col-span-2 text-right font-semibold">
                          ₹{(row.quantity * row.unitPrice).toFixed(0)}
                        </div>
                        <div className="col-span-1 flex justify-end">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-rose-600"
                            onClick={() => setBillRows((p) => p.filter((_, i) => i !== idx))}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Order Information */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold text-blue-700">Order Information</h3>

                <div className="rounded-lg bg-slate-50 border p-2.5 space-y-1.5">
                  <Label className="text-xs font-semibold">Select Client Input Method</Label>
                  <div className="flex items-center gap-4 text-xs">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={clientInputMethod === "manual"}
                        onChange={() => {
                          setClientInputMethod("manual");
                          setSelectedClientId("");
                        }}
                      />
                      Manual Entry
                    </label>
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="radio"
                        checked={clientInputMethod === "existing"}
                        onChange={() => setClientInputMethod("existing")}
                      />
                      Existing Clients
                    </label>
                  </div>
                  {clientInputMethod === "existing" && (
                    <div className="pt-1.5">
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
                        placeholder="Search & select existing client..."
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
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Department *</Label>
                    {actorLevel <= 3 ? (
                      <InfiniteScrollSelect
                        value={selectedDeptHeadId}
                        onChange={(v) => setSelectedDeptHeadId(v)}
                        placeholder="Select department"
                        onSearchChange={setDeptSearch}
                        fetchNextPage={() => {}}
                        options={departmentHeads
                          .filter(
                            (d) =>
                              !deptSearch ||
                              d.name.toLowerCase().includes(deptSearch.toLowerCase()) ||
                              d.department.toLowerCase().includes(deptSearch.toLowerCase())
                          )
                          .map((d) => ({
                            value: d.id,
                            label: `${d.department} (${d.name}${d.orgUnitName ? ` · ${d.orgUnitName}` : ""})`,
                          }))}
                        selectedLabel={(() => {
                          const d = departmentHeads.find((x) => x.id === selectedDeptHeadId);
                          return d ? `${d.department} (${d.name})` : undefined;
                        })()}
                      />
                    ) : (
                      <Input value={actorDepartment} readOnly className="h-9 text-xs bg-slate-50" />
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Client Name *</Label>
                    <Input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Enter name" required className="h-9 text-xs" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Mobile Number *</Label>
                    <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="Enter 10-digit" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Address</Label>
                    <Input value={deliveryAddress} onChange={(e) => setDeliveryAddress(e.target.value)} placeholder="Enter address" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Order Date</Label>
                    <Input type="date" value={orderDate} onChange={(e) => setOrderDate(e.target.value)} className="h-9 text-xs" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs">GSTIN</Label>
                    <Input value={clientGSTIN} onChange={(e) => setClientGSTIN(e.target.value)} placeholder="Enter GSTIN (optional)" className="h-9 text-xs" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">GST Name</Label>
                    <Input value={clientGSTName} onChange={(e) => setClientGSTName(e.target.value)} placeholder="Enter GST Registered Name (optional)" className="h-9 text-xs" />
                  </div>
                </div>
              </div>
            </div>

            {/* Right 4 Columns: Payment Section + Order Summary */}
            <div className="lg:col-span-4 space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                <h3 className="text-sm font-semibold text-blue-700">Payment Section</h3>

                <div className="space-y-1">
                  <Label className="text-xs">₹ Paid Amount</Label>
                  <Input
                    type="number"
                    min={0}
                    value={paidStatusChoice === "Paid" ? totals.netTotal.toFixed(2) : paidAmountInput}
                    onChange={(e) => {
                      setPaidAmountInput(e.target.value);
                      if (paidStatusChoice === "Paid") setPaidStatusChoice("Partial");
                    }}
                    className="h-9 text-xs"
                  />
                  <div className="rounded bg-slate-50 px-2.5 py-1.5 flex justify-between text-xs">
                    <span className="text-slate-600">Remaining:</span>
                    <strong className="text-emerald-600">₹{totals.remaining.toFixed(2)}</strong>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px] border-emerald-500 text-emerald-700"
                      onClick={() => {
                        setPaidStatusChoice("Paid");
                        setPaidAmountInput(totals.netTotal.toFixed(2));
                      }}
                    >
                      Mark Paid
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-[11px] border-amber-500 text-amber-700"
                      onClick={() => {
                        setPaidStatusChoice("Partial");
                        setPaidAmountInput((totals.netTotal * 0.5).toFixed(2));
                      }}
                    >
                      50% Partial
                    </Button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs">% Discount</Label>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded bg-slate-100 border">
                    <button
                      type="button"
                      onClick={() => setDiscountType("fixed")}
                      className={`py-1 rounded text-[11px] font-medium ${discountType === "fixed" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                    >
                      ₹ Fixed Amount
                    </button>
                    <button
                      type="button"
                      onClick={() => setDiscountType("percentage")}
                      className={`py-1 rounded text-[11px] font-medium ${discountType === "percentage" ? "bg-indigo-600 text-white" : "text-slate-600"}`}
                    >
                      % Percentage
                    </button>
                  </div>
                  <Input
                    type="number"
                    min={0}
                    value={discountVal}
                    onChange={(e) => setDiscountVal(e.target.value)}
                    placeholder="Enter discount amount"
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Order Platform</Label>
                  <Select value={orderPlatform} onValueChange={(v) => setOrderPlatform(v as "Offline" | "Online" | "Shopify")}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Offline">Offline</SelectItem>
                      <SelectItem value="Online">Online</SelectItem>
                      <SelectItem value="Shopify">Shopify</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Payment Status *</Label>
                  <Select value={paidStatusChoice} onValueChange={(v) => setPaidStatusChoice(v as "Paid" | "Partial" | "Pending")}>
                    <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Paid">Paid</SelectItem>
                      <SelectItem value="Partial">Partial</SelectItem>
                      <SelectItem value="Pending">Pending</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs">Mode of Payment *</Label>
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

              {/* Order Summary */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs">
                <h3 className="text-sm font-semibold text-blue-700">Order Summary</h3>
                <div className="flex justify-between">
                  <span className="text-slate-600">Products Value:</span>
                  <span>₹{totals.base.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">Subtotal (incl. GST):</span>
                  <span>₹{totals.subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between font-bold text-sm border-t pt-1.5">
                  <span>Grand Total:</span>
                  <span className="text-indigo-700">₹{totals.netTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-emerald-600">
                  <span>Paid:</span>
                  <span>₹{totals.paid.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-700">
                  <span>Remaining:</span>
                  <span>₹{totals.remaining.toFixed(2)}</span>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <Badge variant="outline" className="bg-slate-800 text-white text-[10px]">
                    {paidStatusChoice}
                  </Badge>
                  <span className="text-[11px] text-slate-500">{totals.pctPaid.toFixed(1)}% Paid</span>
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t pt-3 gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => submitBillOrder(false)}
              className="bg-indigo-600 hover:bg-indigo-700 text-white"
            >
              {saving ? "Saving..." : "Save Order"}
            </Button>
            <Button
              type="button"
              disabled={saving}
              onClick={() => submitBillOrder(true)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
            >
              <Printer className="h-4 w-4" /> Submit &amp; Print
            </Button>
          </DialogFooter>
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
