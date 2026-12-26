"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowLeftRight, Package, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { LinkFieldSelect, type LinkFieldOption } from "@/components/ui/link-field-select";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Item = {
  _id: string;
  code: string;
  name: string;
  hsnCode: string;
  unit: string;
  batchNo: string;
  mrp: number;
  purchaseRate: number;
  saleRate: number;
  gstApplicable?: boolean;
  gstPct: number;
  cgstPct?: number;
  sgstPct?: number;
  igstPct?: number;
  cessPct?: number;
  openingStock: number;
  currentStock: number;
  warehouse?: string;
  minStock?: number;
  status?: "CONTINUE" | "DISCONTINUE";
  itemKind?: "GOODS" | "SERVICE";
  isHidden?: boolean;
  allowDecimal?: boolean;
  fastSearch?: string;
  manufacturer?: string;
  itemGroup?: string;
  hsnDescription?: string;
  taxability?: Taxability;
  costRate?: number;
  rateB?: number;
  rateC?: number;
  conversionCase?: number;
  defaultSaleQty?: number;
  allowNegative?: boolean;
};
type Taxability = "TAXABLE" | "EXEMPT" | "NIL_RATED" | "NON_GST";
const TAXABILITY: { value: Taxability; label: string }[] = [
  { value: "TAXABLE", label: "Taxable" },
  { value: "EXEMPT", label: "Exempt" },
  { value: "NIL_RATED", label: "Nil Rated" },
  { value: "NON_GST", label: "Non-GST" },
];
const UNITS = ["PCS", "NOS", "BOX", "SET", "KG", "GM", "LTR", "ML", "MTR", "PKT", "DOZ", "PAIR", "HRS", "JOB"];
type StockMovement = { _id: string; itemName: string; movementType: string; movementDate: string; qtyIn: number; qtyOut: number; balanceQty: number; warehouse: string; sourceDocNo: string; notes: string };
const EMPTY = {
  code: "",
  name: "",
  status: "CONTINUE" as "CONTINUE" | "DISCONTINUE",
  itemKind: "GOODS" as "GOODS" | "SERVICE",
  isHidden: false,
  allowDecimal: true,
  fastSearch: "",
  manufacturer: "",
  itemGroup: "",
  hsnDescription: "",
  taxability: "TAXABLE" as Taxability,
  costRate: 0,
  rateB: 0,
  rateC: 0,
  conversionCase: 0,
  defaultSaleQty: 0,
  allowNegative: false,
  hsnCode: "",
  unit: "PCS",
  batchNo: "",
  mrp: 0,
  purchaseRate: 0,
  saleRate: 0,
  gstApplicable: true,
  gstPct: 18,
  cgstPct: 9,
  sgstPct: 9,
  igstPct: 18,
  cessPct: 0,
  openingStock: 0,
};

const labelCls = "mb-1.5 block text-xs";
const inputCls = "h-9 text-xs";
const selectCls = "h-9 w-full rounded-md border border-input bg-white px-2 text-xs";

function YesNo({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="inline-flex h-9 overflow-hidden rounded-md border border-slate-200 bg-white">
      {[true, false].map((v) => (
        <button
          key={String(v)}
          type="button"
          onClick={() => onChange(v)}
          className={`cursor-pointer px-4 text-xs font-medium transition-colors ${
            value === v ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"
          }`}
        >
          {v ? "Yes" : "No"}
        </button>
      ))}
    </div>
  );
}

export default function MargItemMasterPage() {
  const [rows, setRows] = useState<Item[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  const [showMovements, setShowMovements] = useState(false);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(10);
  const [search, setSearch] = useState("");
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [adjForm, setAdjForm] = useState({ itemId: "", movementType: "STOCK_ADJUSTMENT" as "STOCK_ADJUSTMENT" | "DAMAGE" | "EXPIRY" | "PHYSICAL_RECONCILIATION", direction: "IN" as "IN" | "OUT", qty: 1, notes: "" });
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();
  const activeCompany = companies.find((c) => c._id === activeCompanyId);

  const adjItemOptions: LinkFieldOption[] = rows.map((r) => ({
    value: r._id,
    label: r.name,
    description: `Stock: ${r.currentStock} ${r.unit}`,
    meta: { code: r.code || "", stock: `${r.currentStock} ${r.unit}`, rate: `₹${r.saleRate.toLocaleString()}` },
  }));

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setMovements([]);
      setPagination({ page: 1, limit, total: 0, totalPages: 1 });
      return;
    }
    const qs = new URLSearchParams({
      companyId: activeCompanyId,
      page: String(page),
      limit: String(limit),
    });
    if (search.trim()) qs.set("search", search.trim());

    const [res, mRes] = await Promise.all([
      fetch(`/api/v1/marg/items?${qs.toString()}`),
      fetch(`/api/v1/marg/inventory/movements?companyId=${activeCompanyId}`),
    ]);
    const [json, mJson] = await Promise.all([res.json(), mRes.json()]);
    if (res.ok) {
      setRows(json.data || []);
      if (json.pagination) setPagination(json.pagination);
    }
    if (mRes.ok) setMovements(mJson.data || []);
  }, [activeCompanyId, page, limit, search]);

  const submitAdjustment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId || !adjForm.itemId) return toast.error("Select an item");
    const res = await fetch("/api/v1/marg/inventory/movements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "ADJUST", companyId: activeCompanyId, ...adjForm }),
    });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || "Failed to adjust stock");
    toast.success("Stock movement recorded");
    setAdjOpen(false);
    load();
  };

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setOpen(true);
  };

  const openEdit = (r: Item) => {
    setEditId(r._id);
    const applicable = r.gstApplicable !== false && (r.gstPct ?? 0) > 0;
    const igst = r.igstPct ?? r.gstPct ?? 18;
    setForm({
      code: r.code,
      name: r.name,
      status: r.status || "CONTINUE",
      itemKind: r.itemKind || "GOODS",
      isHidden: !!r.isHidden,
      allowDecimal: r.allowDecimal !== false,
      fastSearch: r.fastSearch || "",
      manufacturer: r.manufacturer || "",
      itemGroup: r.itemGroup || "",
      hsnDescription: r.hsnDescription || "",
      taxability: r.taxability || (applicable ? "TAXABLE" : "EXEMPT"),
      costRate: r.costRate || 0,
      rateB: r.rateB || 0,
      rateC: r.rateC || 0,
      conversionCase: r.conversionCase || 0,
      defaultSaleQty: r.defaultSaleQty || 0,
      allowNegative: !!r.allowNegative,
      hsnCode: r.hsnCode,
      unit: r.unit,
      batchNo: r.batchNo,
      mrp: r.mrp,
      purchaseRate: r.purchaseRate,
      saleRate: r.saleRate,
      gstApplicable: applicable,
      gstPct: applicable ? igst : 0,
      cgstPct: applicable ? (r.cgstPct ?? igst / 2) : 0,
      sgstPct: applicable ? (r.sgstPct ?? igst / 2) : 0,
      igstPct: applicable ? igst : 0,
      cessPct: applicable ? (r.cessPct ?? 0) : 0,
      openingStock: r.openingStock,
    });
    setOpen(true);
  };

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    if (!form.name.trim()) return toast.error("Item name is required");
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/marg/items", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editId ? { id: editId, ...form } : { ...form, companyId: activeCompanyId }),
      });
      if (!res.ok) return toast.error("Failed to save item");
      toast.success(editId ? "Item updated" : "Item added to inventory");
      setOpen(false);
      setForm(EMPTY);
      setEditId(null);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/items?id=${id}`, { method: "DELETE" });
    toast.success("Item deleted");
    load();
  };

  return (
    <div className="space-y-4">
      {!open ? (
        <>
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">4. Item Master (Inventory)</h1>
          <p className="text-xs text-slate-500">Manage product catalog, HSN, MRP, Purchase/Sale rates, GST %, and live stock.</p>
        </div>
        <div className="flex gap-2">
          <Button
            variant={showMovements ? "default" : "outline"}
            size="sm"
            onClick={() => setShowMovements((v) => !v)}
          >
            {showMovements ? "Back to Item Master" : "Recent Stock Movements (Audit Trail)"}
          </Button>
          <Button variant="outline" size="sm" onClick={() => { setAdjForm({ ...adjForm, itemId: rows[0]?._id || "" }); setAdjOpen(true); }}>
            <ArrowLeftRight className="h-4 w-4 mr-1.5" /> Adjust Stock
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Add Item
          </Button>
        </div>
      </div>

      {!showMovements ? (
      <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Input
          placeholder="Search item name, code, HSN or batch..."
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          className="w-64 h-8 bg-white"
        />
        <div className="flex items-center gap-2">
          <span className="text-slate-500">Rows:</span>
          <select
            value={limit}
            onChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(1);
            }}
            className="h-8 border rounded px-2 bg-white"
          >
            <option value={10}>10</option>
            <option value={25}>25</option>
            <option value={50}>50</option>
            <option value={100}>100</option>
          </select>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs [&_th]:border-r [&_td]:border-r [&_th]:border-slate-200 [&_td]:border-slate-200 [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Item Name</th>
              <th className="py-2.5 px-3">Company / Group</th>
              <th className="py-2.5 px-3">HSN / Batch</th>
              <th className="py-2.5 px-3">Pur. Rate</th>
              <th className="py-2.5 px-3">Sale Rate</th>
              <th className="py-2.5 px-3">GST</th>
              <th className="py-2.5 px-3">Stock</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">No items yet. Click Add Item to create one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.code}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900">
                  <div className="flex items-center gap-1.5">
                    <Package className="h-3.5 w-3.5 shrink-0 text-slate-400" /> {r.name}
                    {r.itemKind === "SERVICE" && <span className="rounded bg-sky-50 px-1.5 text-[10px] font-medium text-sky-700">Service</span>}
                    {r.status === "DISCONTINUE" && <span className="rounded bg-amber-50 px-1.5 text-[10px] font-medium text-amber-700">Discontinued</span>}
                    {r.isHidden && <span className="rounded bg-slate-100 px-1.5 text-[10px] font-medium text-slate-500">Hidden</span>}
                  </div>
                </td>
                <td className="py-2.5 px-3 text-slate-500">
                  {[r.manufacturer, r.itemGroup].filter(Boolean).join(" / ") || "—"}
                </td>
                <td className="py-2.5 px-3 text-slate-500">{r.hsnCode || "—"} {r.batchNo ? `· ${r.batchNo}` : ""}</td>
                <td className="py-2.5 px-3">₹{r.purchaseRate.toLocaleString()}</td>
                <td className="py-2.5 px-3 font-semibold">₹{r.saleRate.toLocaleString()}</td>
                <td className="py-2.5 px-3">
                  {r.gstApplicable === false || r.gstPct === 0 ? (
                    <span className="text-slate-400">
                      {TAXABILITY.find((t) => t.value === r.taxability && t.value !== "TAXABLE")?.label || "No"} (0%)
                    </span>
                  ) : (
                    <span>
                      {r.igstPct ?? r.gstPct}%{" "}
                      <span className="text-[10px] text-slate-400">
                        ({r.cgstPct ?? r.gstPct / 2}+{r.sgstPct ?? r.gstPct / 2})
                      </span>
                    </span>
                  )}
                </td>
                <td className={`py-2.5 px-3 font-bold ${r.currentStock <= 0 ? "text-red-600" : "text-emerald-700"}`}>{r.currentStock} {r.unit}</td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <IconTooltip label="Edit Item">
                      <Button variant="outline" size="sm" aria-label="Edit Item" className="h-7 px-2" onClick={() => openEdit(r)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </IconTooltip>
                    <IconTooltip label="Delete Item">
                      <Button variant="outline" size="sm" aria-label="Delete Item" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </IconTooltip>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
        <div>
          Showing {pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.limit + 1}–
          {Math.min(pagination.page * pagination.limit, pagination.total)} of {pagination.total} items
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <span>
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-7 px-2.5"
            disabled={page >= pagination.totalPages}
            onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
          >
            Next
          </Button>
        </div>
      </div>
      </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-50 border-b text-xs font-semibold text-slate-700">
            Recent Stock Movements (Audit Trail)
          </div>
          <table className="w-full text-xs [&_th]:border-r [&_td]:border-r [&_th]:border-slate-200 [&_td]:border-slate-200 [&_th:last-child]:border-r-0 [&_td:last-child]:border-r-0">
            <thead className="bg-slate-50 border-b text-left text-slate-600">
              <tr>
                <th className="py-2 px-3">Date</th>
                <th className="py-2 px-3">Item</th>
                <th className="py-2 px-3">Type</th>
                <th className="py-2 px-3">Warehouse</th>
                <th className="py-2 px-3">In</th>
                <th className="py-2 px-3">Out</th>
                <th className="py-2 px-3">Balance</th>
                <th className="py-2 px-3">Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {movements.length === 0 ? (
                <tr><td colSpan={8} className="py-8 text-center text-slate-400">No stock movements recorded yet.</td></tr>
              ) : movements.slice(0, 25).map((m) => (
                <tr key={m._id} className="hover:bg-slate-50">
                  <td className="py-2 px-3">{new Date(m.movementDate).toLocaleDateString()}</td>
                  <td className="py-2 px-3 font-medium">{m.itemName}</td>
                  <td className="py-2 px-3 text-[10px] font-mono">{m.movementType}</td>
                  <td className="py-2 px-3">{m.warehouse}</td>
                  <td className="py-2 px-3 text-emerald-700">{m.qtyIn || "—"}</td>
                  <td className="py-2 px-3 text-red-600">{m.qtyOut || "—"}</td>
                  <td className="py-2 px-3 font-semibold">{m.balanceQty}</td>
                  <td className="py-2 px-3 text-slate-500">{m.sourceDocNo || m.notes || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={adjOpen} onOpenChange={setAdjOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Record Stock Adjustment</DialogTitle></DialogHeader>
          <form onSubmit={submitAdjustment} className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <Label className="mb-1 block text-xs">Item *</Label>
              <LinkFieldSelect
                value={adjForm.itemId}
                onChange={(value) => setAdjForm({ ...adjForm, itemId: value })}
                options={adjItemOptions}
                placeholder="Select item..."
                entityLabel="Item"
                filterDescription={
                  <>
                    Filtered by: is enabled and <em className="italic">Company</em> equals{" "}
                    &ldquo;{activeCompany?.name || "Active Company"}&rdquo;.
                  </>
                }
                advancedColumns={[
                  { key: "code", label: "Code", mono: true },
                  { key: "stock", label: "Stock", mono: true },
                  { key: "rate", label: "Sale Rate", mono: true },
                ]}
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Type</Label>
              <LinkFieldSelect
                value={adjForm.movementType}
                onChange={(value) => {
                  if (value) setAdjForm({ ...adjForm, movementType: value as typeof adjForm.movementType });
                }}
                options={[
                  { value: "STOCK_ADJUSTMENT", label: "Stock Adjustment" },
                  { value: "DAMAGE", label: "Damage" },
                  { value: "EXPIRY", label: "Expiry" },
                  { value: "PHYSICAL_RECONCILIATION", label: "Physical Reconciliation" },
                ]}
                placeholder="Select type..."
                entityLabel="Movement Type"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Direction</Label>
              <LinkFieldSelect
                value={adjForm.direction}
                onChange={(value) => {
                  if (value) setAdjForm({ ...adjForm, direction: value as "IN" | "OUT" });
                }}
                options={[
                  { value: "IN", label: "Inward (+)" },
                  { value: "OUT", label: "Outward (-)" },
                ]}
                placeholder="Select direction..."
                entityLabel="Direction"
              />
            </div>
            <div><Label className="mb-1 block text-xs">Quantity *</Label><Input required type="number" min={1} value={adjForm.qty} onChange={(e) => setAdjForm({ ...adjForm, qty: Number(e.target.value) })} className="h-9 text-xs" /></div>
            <div><Label className="mb-1 block text-xs">Notes</Label><Input value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} className="h-9 text-xs" /></div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAdjOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">Save Movement</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
        </>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Full-page Header (matching Sales Bill & Company Profile Forms) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 px-2.5">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {editId ? `Edit Item${form.name ? `: ${form.name}` : ""}` : "New Item"}
                </h1>
                <p className="text-xs text-slate-500">
                  Configure product catalog details, pricing, opening stock, and HSN / GST rates.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={submitting} onClick={() => submit()}>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Item" : "Save Item"}
              </Button>
            </div>
          </div>

          {/* Full-page Form Card */}
          <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="space-y-6 p-4 sm:p-6">
              {/* Section 1: Product Details */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-900">Product Details</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                  <div className="sm:col-span-2">
                    <Label className={labelCls}>
                      Product <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })}
                      placeholder="PRODUCT NAME"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Code</Label>
                    <Input
                      value={form.code}
                      onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })}
                      placeholder="Auto if blank"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Fast Search</Label>
                    <Input
                      value={form.fastSearch}
                      onChange={(e) => setForm({ ...form, fastSearch: e.target.value.toUpperCase() })}
                      placeholder="SHORT NAME / ALIAS"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Status</Label>
                    <select
                      value={form.status}
                      onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
                      className={selectCls}
                    >
                      <option value="CONTINUE">Continue</option>
                      <option value="DISCONTINUE">Discontinue</option>
                    </select>
                  </div>
                  <div>
                    <Label className={labelCls}>Type</Label>
                    <select
                      value={form.itemKind}
                      onChange={(e) => setForm({ ...form, itemKind: e.target.value as typeof form.itemKind })}
                      className={selectCls}
                    >
                      <option value="GOODS">Goods</option>
                      <option value="SERVICE">Service</option>
                    </select>
                  </div>
                  <div>
                    <Label className={labelCls}>Unit</Label>
                    <Input
                      list="item-units"
                      value={form.unit}
                      onChange={(e) => setForm({ ...form, unit: e.target.value.toUpperCase() })}
                      placeholder="PCS"
                      className={inputCls}
                    />
                    <datalist id="item-units">
                      {UNITS.map((u) => <option key={u} value={u} />)}
                    </datalist>
                  </div>
                  <div>
                    <Label className={labelCls}>Batch No</Label>
                    <Input
                      value={form.batchNo}
                      onChange={(e) => setForm({ ...form, batchNo: e.target.value.toUpperCase() })}
                      placeholder="Optional"
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Company</Label>
                    <Input
                      value={form.manufacturer}
                      onChange={(e) => setForm({ ...form, manufacturer: e.target.value.toUpperCase() })}
                      placeholder="MANUFACTURER / BRAND"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Group</Label>
                    <Input
                      value={form.itemGroup}
                      onChange={(e) => setForm({ ...form, itemGroup: e.target.value.toUpperCase() })}
                      placeholder="PRODUCT GROUP"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Decimal Qty</Label>
                    <YesNo value={form.allowDecimal} onChange={(v) => setForm({ ...form, allowDecimal: v })} />
                  </div>
                  <div>
                    <Label className={labelCls}>Hide</Label>
                    <YesNo value={form.isHidden} onChange={(v) => setForm({ ...form, isHidden: v })} />
                  </div>
                </div>
              </div>

              {/* Section 2: HSN / GST */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">HSN / SAC &amp; GST</h2>
                  <p className="text-[11px] text-slate-500">
                    Local sales use CGST + SGST; sales to another state use IGST.
                  </p>
                </div>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-4">
                  <div>
                    <Label className={labelCls}>{form.itemKind === "SERVICE" ? "SAC Code" : "HSN Code"}</Label>
                    <Input
                      placeholder={form.itemKind === "SERVICE" ? "e.g. 998410" : "e.g. 8526"}
                      value={form.hsnCode}
                      onChange={(e) => setForm({ ...form, hsnCode: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "") })}
                      className={`${inputCls} font-mono`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <Label className={labelCls}>HSN / SAC Description</Label>
                    <Input
                      value={form.hsnDescription}
                      onChange={(e) => setForm({ ...form, hsnDescription: e.target.value.toUpperCase() })}
                      placeholder="e.g. SOFTWARE"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Taxability</Label>
                    <select
                      value={form.taxability}
                      onChange={(e) => {
                        const taxability = e.target.value as Taxability;
                        if (taxability === "TAXABLE") {
                          const igst = form.igstPct || 18;
                          setForm({ ...form, taxability, gstApplicable: true, igstPct: igst, gstPct: igst, cgstPct: igst / 2, sgstPct: igst / 2 });
                        } else {
                          setForm({ ...form, taxability, gstApplicable: false, gstPct: 0, igstPct: 0, cgstPct: 0, sgstPct: 0, cessPct: 0 });
                        }
                      }}
                      className={selectCls}
                    >
                      {TAXABILITY.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </div>
                </div>

                {form.taxability === "TAXABLE" ? (
                  <div className="grid grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-4">
                    <div>
                      <Label className={labelCls}>IGST %</Label>
                      <Input
                        type="number" min={0} max={100} step="0.01"
                        value={form.igstPct}
                        onChange={(e) => {
                          const igst = Number(e.target.value || 0);
                          const half = Math.round((igst / 2) * 100) / 100;
                          setForm({ ...form, igstPct: igst, gstPct: igst, cgstPct: half, sgstPct: half });
                        }}
                        className={`${inputCls} bg-white`}
                      />
                    </div>
                    <div>
                      <Label className={labelCls}>CGST %</Label>
                      <Input
                        type="number" min={0} max={100} step="0.01"
                        value={form.cgstPct}
                        onChange={(e) => {
                          const cgst = Number(e.target.value || 0);
                          const total = Math.round((cgst + form.sgstPct) * 100) / 100;
                          setForm({ ...form, cgstPct: cgst, igstPct: total, gstPct: total });
                        }}
                        className={`${inputCls} bg-white`}
                      />
                    </div>
                    <div>
                      <Label className={labelCls}>SGST %</Label>
                      <Input
                        type="number" min={0} max={100} step="0.01"
                        value={form.sgstPct}
                        onChange={(e) => {
                          const sgst = Number(e.target.value || 0);
                          const total = Math.round((form.cgstPct + sgst) * 100) / 100;
                          setForm({ ...form, sgstPct: sgst, igstPct: total, gstPct: total });
                        }}
                        className={`${inputCls} bg-white`}
                      />
                    </div>
                    <div>
                      <Label className={labelCls}>Cess %</Label>
                      <Input
                        type="number" min={0} max={100} step="0.01"
                        value={form.cessPct}
                        onChange={(e) => setForm({ ...form, cessPct: Number(e.target.value || 0) })}
                        className={`${inputCls} bg-white`}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-3 text-xs text-slate-500">
                    {TAXABILITY.find((t) => t.value === form.taxability)?.label} item: 0% CGST, SGST and IGST.
                  </div>
                )}
              </div>

              {/* Section 3: Rates */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <div>
                  <h2 className="text-xs font-semibold text-slate-900">Rates</h2>
                  <p className="text-[11px] text-slate-500">Rate-A is the default sale rate used on sales bills.</p>
                </div>
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-6">
                  {([
                    ["mrp", "M.R.P."],
                    ["purchaseRate", "P. Rate"],
                    ["costRate", "Cost"],
                    ["saleRate", "Rate-A"],
                    ["rateB", "Rate-B"],
                    ["rateC", "Rate-C"],
                  ] as const).map(([key, label]) => (
                    <div key={key}>
                      <Label className={labelCls}>{label} (₹)</Label>
                      <Input
                        type="number" min={0} step="0.01" placeholder="0"
                        value={form[key] || ""}
                        onChange={(e) => setForm({ ...form, [key]: Number(e.target.value) })}
                        className={inputCls}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 4: Stock */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">Stock</h2>
                <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
                  <div>
                    <Label className={labelCls}>Opening Stock</Label>
                    <Input
                      type="number" min={0} step={form.allowDecimal ? "0.001" : "1"} placeholder="0"
                      disabled={!!editId}
                      title={editId ? "Change stock through Adjust Stock" : undefined}
                      value={form.openingStock || ""}
                      onChange={(e) => setForm({ ...form, openingStock: Number(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Conv. Case</Label>
                    <Input
                      type="number" min={0} placeholder="Units per case"
                      value={form.conversionCase || ""}
                      onChange={(e) => setForm({ ...form, conversionCase: Number(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Def. Sale Qty</Label>
                    <Input
                      type="number" min={0} step={form.allowDecimal ? "0.001" : "1"} placeholder="1"
                      value={form.defaultSaleQty || ""}
                      onChange={(e) => setForm({ ...form, defaultSaleQty: Number(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <Label className={labelCls}>Negative Stock</Label>
                    <YesNo value={form.allowNegative} onChange={(v) => setForm({ ...form, allowNegative: v })} />
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs">
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Item" : "Save Item"}
              </Button>
            </div>
          </form>

          <div className="text-xs text-slate-400">
            <button type="button" onClick={() => setOpen(false)} className="hover:text-slate-600 hover:underline">
              ← Back to Item Master
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
