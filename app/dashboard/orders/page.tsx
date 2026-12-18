"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Barcode,
  Download,
  FileText,
  History,
  Package,
  Plus,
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
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { exportRowsToCsv, exportRowsToPdf } from "@/lib/crm/export-utils";

interface ProductItem {
  _id: string;
  uniqueId: string;
  barcodeNumber: string;
  productName: string;
  productType: string;
  inventoryType: string;
  quantity: number;
  costPrice: number;
  sellingPrice: number;
  gstPercent: number;
  customValues?: Record<string, unknown>;
}

interface ActiveCustomField {
  key: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}

interface ActiveFormTemplate {
  _id: string;
  departmentHeadName?: string;
  inventoryTypeName: string;
  standardFields?: Array<{ fieldKey: string; label: string; type?: string; required: boolean; defaultValue?: string }>;
  customFields?: ActiveCustomField[];
}

interface HierarchyUserOption {
  id: string;
  name: string;
  roleTitle: string;
  hierarchyLevel: number;
  department: string;
  orgUnitId: string;
  managerId: string;
}

interface DeptHeadOption {
  id: string;
  name: string;
  department: string;
  orgUnitName: string;
}

const LEVEL_NAMES: Record<number, string> = {
  2: "Level 2 · CEO",
  3: "Level 3 · C-Suite",
  4: "Level 4 · Dept Head",
  5: "Level 5 · Manager",
  6: "Level 6 · Team Lead",
  7: "Level 7 · Staff",
};

interface StockMovementItem {
  _id: string;
  type: "In" | "Out" | "Transfer";
  sourceType: string;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  reason: string;
  performedByName: string;
  createdAt: string;
}

export default function ProductListPage() {
  const queryClient = useQueryClient();

  // Role-wise cascading + Inventory Type filter state
  const [draftByLevel, setDraftByLevel] = useState<Record<number, string>>({});
  const [draftInventoryType, setDraftInventoryType] = useState("");
  const [appliedTargetUserId, setAppliedTargetUserId] = useState("ALL");
  const [appliedInventoryType, setAppliedInventoryType] = useState("");
  const [levelSearch, setLevelSearch] = useState<Record<number, string>>({});
  const [filterInvTypeSearch, setFilterInvTypeSearch] = useState("");

  // Role-aware Add Product Wizard
  const [createOpen, setCreateOpen] = useState(false);
  const [addStep, setAddStep] = useState<1 | 2 | 3>(1);
  const [selectedDeptHeadId, setSelectedDeptHeadId] = useState("");
  const [deptHeadSearch, setDeptHeadSearch] = useState("");
  const [invTypeSearch, setInvTypeSearch] = useState("");
  const [uniqueId, setUniqueId] = useState("");
  const [productName, setProductName] = useState("");
  const [productType, setProductType] = useState("General");
  const [quantity, setQuantity] = useState("10");
  const [costPrice, setCostPrice] = useState("0");
  const [sellingPrice, setSellingPrice] = useState("0");
  const [gstPercent, setGstPercent] = useState("18");
  const [selectedFormId, setSelectedFormId] = useState("");
  const [stdValues, setStdValues] = useState<Record<string, string>>({});
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const noopFetchNext = useCallback(() => {}, []);

  // Add/Adjust Stock dialog
  const [stockProd, setStockProd] = useState<ProductItem | null>(null);
  const [stockMode, setStockMode] = useState<"relative" | "reconcile">("relative");
  const [addQty, setAddQty] = useState("5");
  const [physicalCount, setPhysicalCount] = useState("0");
  const [stockReason, setStockReason] = useState("Manual restock");

  // Barcode label print dialog
  const [barcodeProd, setBarcodeProd] = useState<ProductItem | null>(null);

  // Stock Ledger dialog
  const [ledgerProd, setLedgerProd] = useState<ProductItem | null>(null);

  // Bulk CSV Import
  const [importOpen, setImportOpen] = useState(false);
  const [csvText, setCsvText] = useState("");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-inv-products-table",
    initialPageSize: 10,
  });

  const { data: productsData, isLoading } = useQuery<{
    data: ProductItem[];
    meta: { total: number };
    stats: { totalProducts: number; lowStockCount: number };
    actorLevel: number;
    departmentHeads: DeptHeadOption[];
    hierarchyUsers: HierarchyUserOption[];
    inventoryTypes: string[];
    formInventoryMap: Array<{ inventoryTypeName: string; departmentHeadId: string }>;
    formColumns: {
      inventoryTypeName: string;
      standardFields: Array<{ fieldKey: string; label: string; type?: string }>;
      customFields: Array<{ key: string; label: string; type: string }>;
    } | null;
  }>({
    queryKey: ["inv-products", apiParams, appliedTargetUserId, appliedInventoryType],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        inventoryType: appliedInventoryType || "ALL",
        targetUserId: appliedTargetUserId,
      });
      const res = await fetch(`/api/v1/inventory/products?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load products");
      return res.json();
    },
  });

  const { data: productTypesData } = useQuery<{ data: Array<{ _id: string; displayName: string }> }>({
    queryKey: ["inv-product-types"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/config?kind=product_type");
      if (!res.ok) return { data: [] };
      return res.json();
    },
  });

  const rows = productsData?.data ?? [];
  const total = productsData?.meta?.total ?? 0;
  const actorLevel = productsData?.actorLevel ?? 7;
  const departmentHeads = productsData?.departmentHeads ?? [];
  const hierarchyUsers = productsData?.hierarchyUsers ?? [];
  const allInventoryTypes = productsData?.inventoryTypes ?? [];
  const formInventoryMap = productsData?.formInventoryMap ?? [];
  const productTypes = productTypesData?.data ?? [];

  // Inventory Types filtered by selected L4 Dept Head (if L4 selected in cascade)
  const filterInventoryTypeOptions = useMemo(() => {
    const selectedL4 = draftByLevel[4];
    if (selectedL4 && selectedL4 !== "ALL") {
      const deptSpecific = formInventoryMap
        .filter((f) => f.departmentHeadId === selectedL4)
        .map((f) => f.inventoryTypeName);
      if (deptSpecific.length > 0) return Array.from(new Set(deptSpecific)).sort();
    }
    return allInventoryTypes;
  }, [draftByLevel, formInventoryMap, allInventoryTypes]);

  const { data: activeFormData, isFetching: loadingForms } = useQuery<{
    data: ActiveFormTemplate[];
  }>({
    queryKey: ["inv-active-form", selectedDeptHeadId, actorLevel],
    enabled: createOpen || actorLevel >= 4,
    queryFn: async () => {
      const qs = new URLSearchParams({ kind: "active_form" });
      if (actorLevel <= 3 && selectedDeptHeadId) {
        qs.set("departmentHeadId", selectedDeptHeadId);
      }
      const res = await fetch(`/api/v1/inventory/config?${qs.toString()}`);
      if (!res.ok) return { data: [] };
      return res.json();
    },
  });

  const activeForms = activeFormData?.data ?? [];
  const selectedForm =
    activeForms.find((f) => f._id === selectedFormId) ?? null;
  const activeCustomFields = selectedForm?.customFields ?? [];

  // Role-wise cascading filter helpers (L0..L6)
  const cascadeLevels = useMemo(() => {
    if (actorLevel >= 7) return [];
    const start = Math.max(2, actorLevel + 1);
    const levels = [start];
    for (let l = start + 1; l <= 7; l++) {
      if (draftByLevel[l - 1] && draftByLevel[l - 1] !== "ALL") levels.push(l);
      else break;
    }
    return levels;
  }, [actorLevel, draftByLevel]);

  const getLevelOptions = (lvl: number) => {
    const start = Math.max(2, actorLevel + 1);
    const atLevel = hierarchyUsers.filter((u) => u.hierarchyLevel === lvl);
    if (lvl === start) return atLevel;
    const parentId = draftByLevel[lvl - 1];
    if (!parentId || parentId === "ALL") return [];
    const direct = atLevel.filter((u) => u.managerId === parentId);
    if (direct.length > 0) return direct;
    const parent = hierarchyUsers.find((u) => u.id === parentId);
    if (!parent) return [];
    return atLevel.filter(
      (u) =>
        (parent.orgUnitId && u.orgUnitId === parent.orgUnitId) ||
        (parent.department && u.department === parent.department)
    );
  };

  const openAddProductWizard = () => {
    setUniqueId("");
    setProductName("");
    setSelectedFormId("");
    setStdValues({});
    setCustomValues({});
    if (actorLevel <= 3) {
      setSelectedDeptHeadId("");
      setAddStep(1);
    } else {
      setSelectedDeptHeadId("");
      setAddStep(2);
    }
    setCreateOpen(true);
  };

  const { data: movementsData } = useQuery<{ data: StockMovementItem[] }>({
    queryKey: ["inv-movements", ledgerProd?._id],
    enabled: Boolean(ledgerProd),
    queryFn: async () => {
      const res = await fetch(`/api/v1/inventory/products?movementsForId=${ledgerProd?._id}`);
      if (!res.ok) throw new Error("Failed to load stock movements");
      return res.json();
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const hasDynamicStd = (selectedForm?.standardFields?.length ?? 0) > 0;
      const finalUniqueId = hasDynamicStd
        ? (stdValues.uniqueId?.trim() || `SKU-${Date.now().toString().slice(-6)}`)
        : uniqueId;
      const finalProductName = hasDynamicStd
        ? (stdValues.productName?.trim() || `${selectedForm?.inventoryTypeName ?? "Product"} Item`)
        : productName;
      const finalProductType = hasDynamicStd
        ? (stdValues.productType || productTypes[0]?.displayName || "General")
        : productType;
      const finalQty = hasDynamicStd ? (Number(stdValues.quantity ?? 0) || 0) : (Number(quantity) || 0);
      const finalCost = hasDynamicStd ? (Number(stdValues.costPrice ?? 0) || 0) : (Number(costPrice) || 0);
      const finalSell = hasDynamicStd ? (Number(stdValues.sellingPrice ?? 0) || 0) : (Number(sellingPrice) || 0);

      const extraStd: Record<string, unknown> = {};
      if (hasDynamicStd) {
        for (const sf of selectedForm?.standardFields ?? []) {
          if (
            !["uniqueId", "productName", "productType", "costPrice", "sellingPrice", "quantity"].includes(sf.fieldKey) &&
            stdValues[sf.fieldKey] !== undefined
          ) {
            extraStd[sf.fieldKey] = stdValues[sf.fieldKey];
          }
        }
      }

      const res = await fetch("/api/v1/inventory/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uniqueId: finalUniqueId,
          productName: finalProductName,
          productType: finalProductType,
          inventoryType: selectedForm?.inventoryTypeName ?? "Standard",
          departmentHeadId: actorLevel <= 3 ? selectedDeptHeadId || null : null,
          quantity: finalQty,
          costPrice: finalCost,
          sellingPrice: finalSell,
          gstPercent: Number(gstPercent) || 18,
          customValues: { ...extraStd, ...customValues },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to create product");
        return;
      }
      toast.success("Product created with 6-digit barcode");
      setCreateOpen(false);
      setUniqueId("");
      setProductName("");
      setStdValues({});
      setCustomValues({});
      await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
    } finally {
      setSaving(false);
    }
  };

  const handleAdjustStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockProd) return;
    const delta =
      stockMode === "reconcile"
        ? (Number(physicalCount) || 0) - stockProd.quantity
        : Number(addQty) || 0;
    if (delta === 0) {
      toast.error("No stock change detected");
      return;
    }
    const res = await fetch("/api/v1/inventory/products", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: stockProd._id,
        addQuantity: delta,
        reason: stockMode === "reconcile" ? `Physical Reconcile (${stockReason})` : stockReason,
      }),
    });
    if (!res.ok) {
      toast.error("Stock adjustment failed");
      return;
    }
    toast.success("Stock updated & logged in ledger");
    setStockProd(null);
    await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = csvText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const parsedRows = lines
      .filter((l, i) => !(i === 0 && l.toLowerCase().includes("uniqueid")))
      .map((line) => {
        const [uid, pname, ptype, qty, cost, sell] = line.split(",").map((s) => s.trim());
        return {
          uniqueId: uid,
          productName: pname,
          productType: ptype || "General",
          quantity: Number(qty) || 0,
          costPrice: Number(cost) || 0,
          sellingPrice: Number(sell) || 0,
        };
      });
    const res = await fetch("/api/v1/inventory/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "bulk_import", rows: parsedRows }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Bulk import failed");
      return;
    }
    toast.success(`Imported ${json.createdCount} new, updated ${json.updatedCount} existing`);
    setImportOpen(false);
    setCsvText("");
    await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
  };

  const handleDelete = async (p: ProductItem) => {
    if (!confirm(`Delete "${p.productName}"?`)) return;
    const res = await fetch(`/api/v1/inventory/products?id=${p._id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Only L0–L4 can delete products");
      return;
    }
    toast.success("Product deleted");
    await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
  };

  const formColumns = productsData?.formColumns ?? null;

  const columns = useMemo<ColumnDef<ProductItem>[]>(() => {
    const actionsCol: ColumnDef<ProductItem> = {
      id: "actions",
      header: () => <div className="text-center">Actions</div>,
      cell: ({ row }) => (
        <div className="flex items-center justify-center gap-1">
          {actorLevel <= 6 && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs"
              onClick={() => {
                setStockProd(row.original);
                setStockMode("relative");
                setAddQty("5");
                setPhysicalCount(String(row.original.quantity));
              }}
            >
              +/- Stock
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-slate-600"
            onClick={() => setLedgerProd(row.original)}
            title="Stock Ledger"
          >
            <History className="h-3.5 w-3.5" />
          </Button>
          {actorLevel <= 4 && (
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600 hover:bg-rose-50"
              onClick={() => handleDelete(row.original)}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      ),
    };

    if (
      formColumns &&
      (formColumns.standardFields.length > 0 || formColumns.customFields.length > 0)
    ) {
      const dynamicCols: ColumnDef<ProductItem>[] = [];
      for (const sf of formColumns.standardFields) {
        dynamicCols.push({
          id: `std_${sf.fieldKey}`,
          header: sf.label,
          cell: ({ row }) => {
            const rec = row.original as unknown as Record<string, unknown>;
            const rawVal =
              rec[sf.fieldKey] !== undefined
                ? rec[sf.fieldKey]
                : row.original.customValues?.[sf.fieldKey];
            if (sf.fieldKey === "BarcodeNumber" || sf.fieldKey === "barcodeNumber") {
              return (
                <button
                  type="button"
                  onClick={() => setBarcodeProd(row.original)}
                  className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-xs font-mono text-slate-800"
                >
                  <Barcode className="h-3.5 w-3.5" />
                  {String(rawVal ?? row.original.barcodeNumber ?? "—")}
                </button>
              );
            }
            return (
              <span className="text-xs text-slate-800 font-medium">
                {rawVal !== undefined && rawVal !== null && rawVal !== "" ? String(rawVal) : "—"}
              </span>
            );
          },
        });
      }
      for (const cf of formColumns.customFields) {
        dynamicCols.push({
          id: `custom_${cf.key}`,
          header: cf.label,
          cell: ({ row }) => {
            const v = row.original.customValues?.[cf.key];
            return (
              <span className="text-xs text-slate-700">
                {v !== undefined && v !== null && v !== "" ? String(v) : "—"}
              </span>
            );
          },
        });
      }
      dynamicCols.push(actionsCol);
      return dynamicCols;
    }

    return [
      {
        accessorKey: "productName",
        header: ({ column }) => <DataTableColumnHeader column={column} title="Product" />,
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-slate-900">{row.original.productName}</p>
            <p className="text-xs text-slate-500">
              {row.original.uniqueId} · {row.original.inventoryType || "Standard"} · {row.original.productType}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "barcodeNumber",
        header: "Barcode",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => setBarcodeProd(row.original)}
            className="inline-flex items-center gap-1 rounded bg-slate-100 hover:bg-slate-200 px-2 py-0.5 text-xs font-mono text-slate-800"
            title="Print Barcode Label"
          >
            <Barcode className="h-3.5 w-3.5" />
            {row.original.barcodeNumber}
          </button>
        ),
      },
      {
        accessorKey: "quantity",
        header: "Stock",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={
              row.original.quantity <= 5
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }
          >
            {row.original.quantity} pcs
          </Badge>
        ),
      },
      {
        accessorKey: "sellingPrice",
        header: "Pricing (Cost / Sell / GST)",
        cell: ({ row }) => (
          <div className="text-xs text-slate-700">
            <span>Cost: ₹{row.original.costPrice}</span> ·{" "}
            <strong className="text-slate-900">Sell: ₹{row.original.sellingPrice}</strong>{" "}
            <span className="text-slate-500">({row.original.gstPercent}% GST)</span>
          </div>
        ),
      },
      actionsCol,
    ];
  }, [actorLevel, formColumns]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Package className="h-5 w-5 text-[#2874f0]" />
            Product List &amp; Stock Ledger
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Inventory catalog with 6-digit barcodes, atomic stock movements, and CSV import.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {actorLevel <= 5 && (
            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setImportOpen(true)}>
              <Upload className="h-4 w-4" />
              Import CSV
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={() =>
              exportRowsToCsv(
                "product-list.csv",
                ["UniqueID", "Barcode", "Product", "Type", "Stock", "Cost", "Selling", "GST%"],
                rows.map((r) => [
                  r.uniqueId,
                  r.barcodeNumber,
                  r.productName,
                  r.productType,
                  r.quantity,
                  r.costPrice,
                  r.sellingPrice,
                  r.gstPercent,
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
                "Inventory Product List",
                "product-list.pdf",
                ["SKU", "Barcode", "Product", "Type", "Stock", "Selling"],
                rows.map((r) => [
                  r.uniqueId,
                  r.barcodeNumber,
                  r.productName,
                  r.productType,
                  r.quantity,
                  `Rs.${r.sellingPrice}`,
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
            onClick={openAddProductWizard}
          >
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Role-Wise Cascading + Particular Inventory Type Filter Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 flex flex-wrap items-center gap-2.5">
        {cascadeLevels.map((lvl) => {
          const opts = getLevelOptions(lvl);
          const val = draftByLevel[lvl] ?? "ALL";
          const q = (levelSearch[lvl] ?? "").toLowerCase();
          return (
            <div key={lvl} className="w-[215px]">
              <InfiniteScrollSelect
                value={val}
                onChange={(next) => {
                  setDraftByLevel((prev) => {
                    const updated: Record<number, string> = {};
                    for (const [k, v] of Object.entries(prev)) {
                      if (Number(k) < lvl) updated[Number(k)] = v;
                    }
                    if (next && next !== "ALL") updated[lvl] = next;
                    return updated;
                  });
                  if (lvl <= 4) setDraftInventoryType("");
                }}
                placeholder={LEVEL_NAMES[lvl] ?? `Level ${lvl}`}
                onSearchChange={(s) => setLevelSearch((p) => ({ ...p, [lvl]: s }))}
                fetchNextPage={noopFetchNext}
                options={[
                  { value: "ALL", label: `All ${LEVEL_NAMES[lvl] ?? `L${lvl}`}` },
                  ...opts
                    .filter(
                      (u) =>
                        !q ||
                        u.name.toLowerCase().includes(q) ||
                        u.department.toLowerCase().includes(q)
                    )
                    .map((u) => ({
                      value: u.id,
                      label: `${u.name} · ${u.department}`,
                    })),
                ]}
                selectedLabel={
                  val === "ALL"
                    ? `All ${LEVEL_NAMES[lvl] ?? `L${lvl}`}`
                    : opts.find((u) => u.id === val)?.name
                }
              />
            </div>
          );
        })}

        <div className="w-[210px]">
          <InfiniteScrollSelect
            value={draftInventoryType}
            onChange={(v) => setDraftInventoryType(v)}
            placeholder="Select Inventory Type"
            onSearchChange={setFilterInvTypeSearch}
            fetchNextPage={noopFetchNext}
            options={filterInventoryTypeOptions
              .filter(
                (t) =>
                  !filterInvTypeSearch ||
                  t.toLowerCase().includes(filterInvTypeSearch.toLowerCase())
              )
              .map((t) => ({ value: t, label: t }))}
            selectedLabel={draftInventoryType || undefined}
          />
        </div>

        <div className="flex items-center gap-2 ml-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 text-xs"
            onClick={() => {
              setDraftByLevel({});
              setDraftInventoryType("");
              setAppliedTargetUserId("ALL");
              setAppliedInventoryType("");
            }}
          >
            Reset
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!draftInventoryType}
            className="h-9 text-xs bg-[#1e2330] text-white px-4"
            onClick={() => {
              let deepest = "ALL";
              for (let l = 7; l >= 2; l--) {
                if (draftByLevel[l] && draftByLevel[l] !== "ALL") {
                  deepest = draftByLevel[l];
                  break;
                }
              }
              setPagination((p) => ({ ...p, pageIndex: 0 }));
              setAppliedTargetUserId(deepest);
              setAppliedInventoryType(draftInventoryType);
            }}
          >
            Apply
          </Button>
        </div>
      </div>

      {!appliedInventoryType ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
          Select a role and an <strong>Inventory Type</strong> above, then click <strong>Apply</strong> to view the inventory table.
        </div>
      ) : (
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
            searchPlaceholder="Search product name, SKU, barcode, or type..."
            isLoading={isLoading}
          />
        </div>
      )}

      {/* Role-Aware Multi-Step Add Product Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className={addStep === 3 ? "sm:max-w-[640px] max-h-[88vh] overflow-y-auto" : "sm:max-w-[520px]"}>
          <DialogHeader>
            <DialogTitle>
              {addStep === 1
                ? "Step 1: Select Department Head (Level 4)"
                : addStep === 2
                  ? "Select Inventory Type"
                  : `Add Product — ${selectedForm?.inventoryTypeName ?? "Standard"}`}
            </DialogTitle>
            <DialogDescription>
              {addStep === 1
                ? "Choose the Department Head whose inventory types and custom form you want to use."
                : addStep === 2
                  ? "Pick an Inventory Type from this department to load its form."
                  : "Fill in the product details and department-specific fields."}
            </DialogDescription>
          </DialogHeader>

          {addStep === 1 ? (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Department Head (Level 4)</Label>
                <InfiniteScrollSelect
                  value={selectedDeptHeadId}
                  onChange={(v) => {
                    setSelectedDeptHeadId(v);
                    setSelectedFormId("");
                  }}
                  placeholder="Search & select Department Head"
                  onSearchChange={setDeptHeadSearch}
                  fetchNextPage={noopFetchNext}
                  options={departmentHeads
                    .filter(
                      (h) =>
                        !deptHeadSearch ||
                        h.name.toLowerCase().includes(deptHeadSearch.toLowerCase()) ||
                        h.department.toLowerCase().includes(deptHeadSearch.toLowerCase())
                    )
                    .map((h) => ({
                      value: h.id,
                      label: `${h.name} · ${h.department}${h.orgUnitName ? ` (${h.orgUnitName})` : ""}`,
                    }))}
                  selectedLabel={(() => {
                    const h = departmentHeads.find((x) => x.id === selectedDeptHeadId);
                    return h ? `${h.name} · ${h.department}` : undefined;
                  })()}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={!selectedDeptHeadId}
                  onClick={() => setAddStep(2)}
                  className="bg-[#1e2330] text-white gap-1.5"
                >
                  Next <ArrowRight className="h-4 w-4" />
                </Button>
              </DialogFooter>
            </div>
          ) : addStep === 2 ? (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>Inventory Type</Label>
                <InfiniteScrollSelect
                  value={selectedFormId}
                  onChange={(v) => {
                    setSelectedFormId(v);
                    setCustomValues({});
                  }}
                  placeholder={loadingForms ? "Loading inventory types..." : "Select Inventory Type"}
                  onSearchChange={setInvTypeSearch}
                  isLoading={loadingForms}
                  fetchNextPage={noopFetchNext}
                  options={activeForms
                    .filter(
                      (f) =>
                        !invTypeSearch ||
                        f.inventoryTypeName.toLowerCase().includes(invTypeSearch.toLowerCase())
                    )
                    .map((f) => ({
                      value: f._id,
                      label: `${f.inventoryTypeName} (${(f.standardFields?.length ?? 0) + (f.customFields?.length ?? 0)} fields)`,
                    }))}
                  selectedLabel={selectedForm?.inventoryTypeName}
                />
              </div>
              <DialogFooter className="flex justify-between">
                {actorLevel <= 3 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setAddStep(1)}
                    className="gap-1.5 mr-auto"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back
                  </Button>
                )}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={activeForms.length > 0 && !selectedFormId}
                    onClick={() => setAddStep(3)}
                    className="bg-[#1e2330] text-white gap-1.5"
                  >
                    Next <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </DialogFooter>
            </div>
          ) : (
            <form onSubmit={handleCreate} className="space-y-4">
              {(selectedForm?.standardFields?.length ?? 0) > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(selectedForm?.standardFields ?? []).map((sf) => {
                    const val = stdValues[sf.fieldKey] ?? sf.defaultValue ?? "";
                    const t = (sf.type || "text").toLowerCase();
                    if (sf.fieldKey === "productType") {
                      return (
                        <div key={sf.fieldKey} className="space-y-1.5">
                          <Label className="text-xs">
                            {sf.label} {sf.required ? "*" : ""}
                          </Label>
                          {productTypes.length > 0 ? (
                            <Select
                              value={val}
                              onValueChange={(v) =>
                                setStdValues((prev) => ({ ...prev, [sf.fieldKey]: v ?? "" }))
                              }
                            >
                              <SelectTrigger className="h-9 text-xs">
                                <SelectValue placeholder="Select Product Type">
                                  {val || "Select Product Type"}
                                </SelectValue>
                              </SelectTrigger>
                              <SelectContent>
                                {productTypes.map((pt) => (
                                  <SelectItem key={pt._id} value={pt.displayName}>
                                    {pt.displayName}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : (
                            <Input
                              value={val}
                              onChange={(e) =>
                                setStdValues((prev) => ({ ...prev, [sf.fieldKey]: e.target.value }))
                              }
                              required={sf.required}
                            />
                          )}
                        </div>
                      );
                    }
                    return (
                      <div key={sf.fieldKey} className="space-y-1.5">
                        <Label className="text-xs">
                          {sf.label} {sf.required ? "*" : ""}
                        </Label>
                        <Input
                          type={t === "number" ? "number" : t === "image" ? "url" : "text"}
                          value={val}
                          onChange={(e) =>
                            setStdValues((prev) => ({ ...prev, [sf.fieldKey]: e.target.value }))
                          }
                          placeholder={t === "image" ? "Image URL" : `Enter ${sf.label}`}
                          required={sf.required}
                        />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label>Unique SKU / ID</Label>
                      <Input value={uniqueId} onChange={(e) => setUniqueId(e.target.value)} placeholder="SKU-101" required />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Product Type</Label>
                      <Input value={productType} onChange={(e) => setProductType(e.target.value)} />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Product Name</Label>
                    <Input value={productName} onChange={(e) => setProductName(e.target.value)} required />
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs">Qty</Label>
                      <Input type="number" min={0} value={quantity} onChange={(e) => setQuantity(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Cost ₹</Label>
                      <Input type="number" min={0} value={costPrice} onChange={(e) => setCostPrice(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">Sell ₹</Label>
                      <Input type="number" min={0} value={sellingPrice} onChange={(e) => setSellingPrice(e.target.value)} />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs">GST %</Label>
                      <Input type="number" min={0} value={gstPercent} onChange={(e) => setGstPercent(e.target.value)} />
                    </div>
                  </div>
                </>
              )}
              {activeCustomFields.length > 0 && (
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-2.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Department Custom Fields ({selectedForm?.inventoryTypeName ?? "Form"})
                  </p>
                  <div className="grid grid-cols-2 gap-2.5">
                    {activeCustomFields.map((cf) => (
                      <div key={cf.key} className="space-y-1">
                        <Label className="text-xs">
                          {cf.label} {cf.required ? "*" : ""}
                        </Label>
                        {cf.type === "select" && (cf.options?.length ?? 0) > 0 ? (
                          <Select
                            value={customValues[cf.key] ?? ""}
                            onValueChange={(v) =>
                              setCustomValues((prev) => ({ ...prev, [cf.key]: v ?? "" }))
                            }
                          >
                            <SelectTrigger className="h-8 text-xs bg-white">
                              <SelectValue placeholder={`Select ${cf.label}`} />
                            </SelectTrigger>
                            <SelectContent>
                              {(cf.options ?? []).map((opt) => (
                                <SelectItem key={opt} value={opt}>
                                  {opt}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            type={cf.type === "number" || cf.type === "date" || cf.type === "email" || cf.type === "tel" ? cf.type : "text"}
                            value={customValues[cf.key] ?? ""}
                            onChange={(e) =>
                              setCustomValues((prev) => ({ ...prev, [cf.key]: e.target.value }))
                            }
                            required={cf.required}
                            className="h-8 text-xs bg-white"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <DialogFooter className="flex justify-between">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setAddStep(2)}
                  className="gap-1.5 mr-auto"
                >
                  <ArrowLeft className="h-4 w-4" /> Back
                </Button>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancel</Button>
                  <Button type="submit" disabled={saving} className="bg-[#1e2330] text-white">
                    {saving ? "Saving..." : "Submit Product"}
                  </Button>
                </div>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Adjust Stock Modal (Relative & Physical Reconcile) */}
      <Dialog open={Boolean(stockProd)} onOpenChange={(o) => !o && setStockProd(null)}>
        <DialogContent className="sm:max-w-[440px]">
          <DialogHeader>
            <DialogTitle>Adjust Stock — {stockProd?.productName}</DialogTitle>
            <DialogDescription>Current Stock: {stockProd?.quantity} pcs</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 border">
            <button
              type="button"
              onClick={() => setStockMode("relative")}
              className={`py-1.5 rounded text-xs font-semibold ${stockMode === "relative" ? "bg-[#1e2330] text-white" : "text-slate-600"}`}
            >
              Relative (+/-)
            </button>
            <button
              type="button"
              onClick={() => setStockMode("reconcile")}
              className={`py-1.5 rounded text-xs font-semibold ${stockMode === "reconcile" ? "bg-[#1e2330] text-white" : "text-slate-600"}`}
            >
              Physical Reconcile
            </button>
          </div>
          <form onSubmit={handleAdjustStock} className="space-y-3">
            {stockMode === "relative" ? (
              <div className="space-y-1.5">
                <Label>Add / Deduct Quantity (negative to deduct)</Label>
                <Input type="number" value={addQty} onChange={(e) => setAddQty(e.target.value)} required />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Actual Physical Count (Delta: {(Number(physicalCount) || 0) - (stockProd?.quantity ?? 0)})</Label>
                <Input type="number" min={0} value={physicalCount} onChange={(e) => setPhysicalCount(e.target.value)} required />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Input value={stockReason} onChange={(e) => setStockReason(e.target.value)} />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setStockProd(null)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Update Stock</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Barcode Label Modal */}
      <Dialog open={Boolean(barcodeProd)} onOpenChange={(o) => !o && setBarcodeProd(null)}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle>Barcode Label — {barcodeProd?.productName}</DialogTitle>
            <DialogDescription>SKU: {barcodeProd?.uniqueId}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border-2 border-dashed border-slate-300 p-6 text-center space-y-2">
            <p className="text-xs font-semibold text-slate-900">{barcodeProd?.productName}</p>
            <p className="text-2xl font-mono font-bold tracking-widest text-slate-900">
              *{barcodeProd?.barcodeNumber}*
            </p>
            <p className="text-xs text-slate-600">
              MRP: ₹{barcodeProd?.sellingPrice} · SKU: {barcodeProd?.uniqueId}
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBarcodeProd(null)}>Close</Button>
            <Button type="button" className="bg-[#1e2330] text-white" onClick={() => window.print()}>
              Print Label
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Stock Ledger Modal */}
      <Dialog open={Boolean(ledgerProd)} onOpenChange={(o) => !o && setLedgerProd(null)}>
        <DialogContent className="sm:max-w-[560px]">
          <DialogHeader>
            <DialogTitle>Stock Ledger — {ledgerProd?.productName}</DialogTitle>
            <DialogDescription>
              SKU: {ledgerProd?.uniqueId} · Total In:{" "}
              {(movementsData?.data ?? []).filter((m) => m.type === "In").reduce((s, m) => s + m.quantity, 0)} · Total Out:{" "}
              {(movementsData?.data ?? []).filter((m) => m.type === "Out").reduce((s, m) => s + m.quantity, 0)}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-[340px] overflow-y-auto text-xs">
            {(movementsData?.data ?? []).map((m) => (
              <div key={m._id} className="flex items-center justify-between rounded-lg border p-2.5">
                <div>
                  <p className="font-semibold text-slate-900">
                    {m.type} ({m.sourceType}) — {m.quantity} pcs
                  </p>
                  <p className="text-slate-500">
                    {m.previousQuantity} → {m.newQuantity} · {m.reason} ({m.performedByName})
                  </p>
                </div>
                <span className="text-slate-400">
                  {new Date(m.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Bulk CSV Import */}
      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Bulk Import Products (CSV)</DialogTitle>
            <DialogDescription>Format: <code>uniqueId, productName, productType, quantity, costPrice, sellingPrice</code></DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkImport} className="space-y-3">
            <textarea
              value={csvText}
              onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setCsvText(e.target.value)}
              placeholder={"SKU-201, Smart Inverter, Electronics, 15, 8000, 11500"}
              rows={5}
              className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-xs font-mono"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setImportOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-[#1e2330] text-white">Import</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
