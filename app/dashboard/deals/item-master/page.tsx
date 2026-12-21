"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Package, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Item = { _id: string; code: string; name: string; hsnCode: string; unit: string; batchNo: string; mrp: number; purchaseRate: number; saleRate: number; gstPct: number; openingStock: number; currentStock: number; warehouse?: string; minStock?: number };
type StockMovement = { _id: string; itemName: string; movementType: string; movementDate: string; qtyIn: number; qtyOut: number; balanceQty: number; warehouse: string; sourceDocNo: string; notes: string };
const EMPTY = { code: "", name: "", hsnCode: "", unit: "PCS", batchNo: "", mrp: 0, purchaseRate: 0, saleRate: 0, gstPct: 18, openingStock: 0 };

export default function MargItemMasterPage() {
  const [rows, setRows] = useState<Item[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [adjOpen, setAdjOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({ itemId: "", movementType: "STOCK_ADJUSTMENT" as "STOCK_ADJUSTMENT" | "DAMAGE" | "EXPIRY" | "PHYSICAL_RECONCILIATION", direction: "IN" as "IN" | "OUT", qty: 1, notes: "" });
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setMovements([]);
      return;
    }
    const [res, mRes] = await Promise.all([
      fetch(`/api/v1/marg/items?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/inventory/movements?companyId=${activeCompanyId}`),
    ]);
    const [json, mJson] = await Promise.all([res.json(), mRes.json()]);
    if (res.ok) setRows(json.data || []);
    if (mRes.ok) setMovements(mJson.data || []);
  }, [activeCompanyId]);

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
    setForm({ code: r.code, name: r.name, hsnCode: r.hsnCode, unit: r.unit, batchNo: r.batchNo, mrp: r.mrp, purchaseRate: r.purchaseRate, saleRate: r.saleRate, gstPct: r.gstPct, openingStock: r.openingStock });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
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
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/items?id=${id}`, { method: "DELETE" });
    toast.success("Item deleted");
    load();
  };

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">4. Item Master (Inventory)</h1>
          <p className="text-xs text-slate-500">Manage product catalog, HSN, MRP, Purchase/Sale rates, GST %, and live stock.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => { setAdjForm({ ...adjForm, itemId: rows[0]?._id || "" }); setAdjOpen(true); }}>
            <ArrowLeftRight className="h-4 w-4 mr-1.5" /> Adjust Stock
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Add Item
          </Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Item Name</th>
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
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No items yet. Click Add Item to create one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.code}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900 flex items-center gap-1.5"><Package className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2.5 px-3 text-slate-500">{r.hsnCode || "—"} {r.batchNo ? `· ${r.batchNo}` : ""}</td>
                <td className="py-2.5 px-3">₹{r.purchaseRate.toLocaleString()}</td>
                <td className="py-2.5 px-3 font-semibold">₹{r.saleRate.toLocaleString()}</td>
                <td className="py-2.5 px-3">{r.gstPct}%</td>
                <td className={`py-2.5 px-3 font-bold ${r.currentStock <= 0 ? "text-red-600" : "text-emerald-700"}`}>{r.currentStock} {r.unit}</td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {movements.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-50 border-b text-xs font-semibold text-slate-700">
            Recent Stock Movements (Audit Trail)
          </div>
          <table className="w-full text-xs">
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
              {movements.slice(0, 15).map((m) => (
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
              <Label className="text-xs">Item *</Label>
              <select required value={adjForm.itemId} onChange={(e) => setAdjForm({ ...adjForm, itemId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Select Item</option>
                {rows.map((r) => <option key={r._id} value={r._id}>{r.name} (Stock: {r.currentStock})</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Type</Label>
              <select value={adjForm.movementType} onChange={(e) => setAdjForm({ ...adjForm, movementType: e.target.value as typeof adjForm.movementType })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="STOCK_ADJUSTMENT">Stock Adjustment</option>
                <option value="DAMAGE">Damage</option>
                <option value="EXPIRY">Expiry</option>
                <option value="PHYSICAL_RECONCILIATION">Physical Reconciliation</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Direction</Label>
              <select value={adjForm.direction} onChange={(e) => setAdjForm({ ...adjForm, direction: e.target.value as "IN" | "OUT" })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="IN">Inward (+)</option>
                <option value="OUT">Outward (-)</option>
              </select>
            </div>
            <div><Label className="text-xs">Quantity *</Label><Input required type="number" min={1} value={adjForm.qty} onChange={(e) => setAdjForm({ ...adjForm, qty: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Notes</Label><Input value={adjForm.notes} onChange={(e) => setAdjForm({ ...adjForm, notes: e.target.value })} /></div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAdjOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">Save Movement</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Item" : "Add Item"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div><Label className="text-xs">Item Name *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label className="text-xs">Item Code</Label><Input placeholder="Auto" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
            <div><Label className="text-xs">HSN Code</Label><Input value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} /></div>
            <div><Label className="text-xs">Unit</Label><Input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} /></div>
            <div><Label className="text-xs">Batch No</Label><Input value={form.batchNo} onChange={(e) => setForm({ ...form, batchNo: e.target.value })} /></div>
            <div><Label className="text-xs">MRP ₹</Label><Input type="number" value={form.mrp || ""} onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Purchase Rate ₹</Label><Input type="number" value={form.purchaseRate || ""} onChange={(e) => setForm({ ...form, purchaseRate: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Sale Rate ₹</Label><Input type="number" value={form.saleRate || ""} onChange={(e) => setForm({ ...form, saleRate: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">GST %</Label><Input type="number" value={form.gstPct} onChange={(e) => setForm({ ...form, gstPct: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Opening Stock</Label><Input type="number" value={form.openingStock || ""} onChange={(e) => setForm({ ...form, openingStock: Number(e.target.value) })} /></div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
