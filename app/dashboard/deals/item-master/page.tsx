"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Package, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Item = { _id: string; code: string; name: string; hsnCode: string; unit: string; batchNo: string; mrp: number; purchaseRate: number; saleRate: number; gstPct: number; openingStock: number; currentStock: number };

const EMPTY = { code: "", name: "", hsnCode: "", unit: "PCS", batchNo: "", mrp: 0, purchaseRate: 0, saleRate: 0, gstPct: 18, openingStock: 0 };

export default function MargItemMasterPage() {
  const [rows, setRows] = useState<Item[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/items");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/items", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    if (!res.ok) return toast.error("Failed to save item");
    toast.success(editId ? "Item updated" : "Item added to inventory");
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
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">4. Item Master (Inventory)</h1>
        <p className="text-xs text-slate-500">Manage product catalog, HSN, MRP, Purchase/Sale rates, GST %, and live stock balances.</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <Input required placeholder="Item Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Item Code (auto)" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        <Input placeholder="HSN Code" value={form.hsnCode} onChange={(e) => setForm({ ...form, hsnCode: e.target.value })} />
        <Input placeholder="Unit (PCS/BOX)" value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} />
        <Input placeholder="Batch No" value={form.batchNo} onChange={(e) => setForm({ ...form, batchNo: e.target.value })} />
        <Input type="number" placeholder="MRP ₹" value={form.mrp || ""} onChange={(e) => setForm({ ...form, mrp: Number(e.target.value) })} />
        <Input type="number" placeholder="Purchase Rate ₹" value={form.purchaseRate || ""} onChange={(e) => setForm({ ...form, purchaseRate: Number(e.target.value) })} />
        <Input type="number" placeholder="Sale Rate ₹" value={form.saleRate || ""} onChange={(e) => setForm({ ...form, saleRate: Number(e.target.value) })} />
        <Input type="number" placeholder="GST %" value={form.gstPct} onChange={(e) => setForm({ ...form, gstPct: Number(e.target.value) })} />
        <Input type="number" placeholder="Opening Stock" value={form.openingStock || ""} onChange={(e) => setForm({ ...form, openingStock: Number(e.target.value) })} />
        <div className="col-span-2 sm:col-span-5 flex gap-2">
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> {editId ? "Update Item" : "Add Item"}</Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</Button>}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 pr-2">Item Name</th>
              <th className="py-2 pr-2">HSN / Batch</th>
              <th className="py-2 pr-2">Pur. Rate</th>
              <th className="py-2 pr-2">Sale Rate</th>
              <th className="py-2 pr-2">GST</th>
              <th className="py-2 pr-2">Current Stock</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="py-6 text-center text-slate-400">No items in inventory yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.code}</td>
                <td className="py-2 pr-2 font-medium text-slate-900 flex items-center gap-1.5"><Package className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2 pr-2 text-slate-500">{r.hsnCode || "—"} {r.batchNo ? `· ${r.batchNo}` : ""}</td>
                <td className="py-2 pr-2">₹{r.purchaseRate.toLocaleString()}</td>
                <td className="py-2 pr-2 font-semibold">₹{r.saleRate.toLocaleString()}</td>
                <td className="py-2 pr-2">{r.gstPct}%</td>
                <td className={`py-2 pr-2 font-bold ${r.currentStock <= 0 ? "text-red-600" : "text-emerald-700"}`}>{r.currentStock} {r.unit}</td>
                <td className="py-2 flex gap-2">
                  <button onClick={() => { setEditId(r._id); setForm({ code: r.code, name: r.name, hsnCode: r.hsnCode, unit: r.unit, batchNo: r.batchNo, mrp: r.mrp, purchaseRate: r.purchaseRate, saleRate: r.saleRate, gstPct: r.gstPct, openingStock: r.openingStock }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => remove(r._id)} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
