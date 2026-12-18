"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Boxes, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type StockItem = { _id: string; sku: string; name: string; barcode: string; uom: string; warehouse: string; qty: number; reorderLevel: number; valuationRate: number; batchNo: string; attributes: string };
type StockEntry = { _id: string; entryNumber: string; entryType: string; itemSku: string; itemName: string; targetWarehouse: string; qty: number; valuationAmount: number };

export default function ErpStockPage() {
  const [items, setItems] = useState<StockItem[]>([]);
  const [entries, setEntries] = useState<StockEntry[]>([]);
  const [alerts, setAlerts] = useState<StockItem[]>([]);
  const [itemForm, setItemForm] = useState({ sku: "", name: "", warehouse: "Main Warehouse", qty: 50, reorderLevel: 10, valuationRate: 1000, batchNo: "" });
  const [moveForm, setMoveForm] = useState({ entryType: "RECEIPT", itemSku: "", targetWarehouse: "Main Warehouse", qty: 5 });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/stock");
    const json = await res.json();
    if (res.ok) {
      setItems(json.items || []);
      setEntries(json.entries || []);
      setAlerts(json.reorderAlerts || []);
      if (!moveForm.itemSku && json.items?.length) {
        setMoveForm((p) => ({ ...p, itemSku: json.items[0].sku }));
      }
    }
  }, [moveForm.itemSku]);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "ITEM", ...itemForm }),
    });
    if (res.ok) {
      toast.success("Item added to Stock Master");
      setItemForm({ sku: "", name: "", warehouse: "Main Warehouse", qty: 50, reorderLevel: 10, valuationRate: 1000, batchNo: "" });
      load();
    }
  };

  const postEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/stock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(moveForm),
    });
    if (res.ok) {
      toast.success("Stock movement posted");
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Stock & Warehouse Inventory</h1>
        <p className="text-xs text-slate-500">
          Item Master & Variants, Multi-Warehouse Stock Entries (Receipt/Issue/Transfer/Reconciliation), Batch/Serial & Reorder Alerts.
        </p>
      </div>

      {alerts.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-800 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
          <span>
            <strong>Reorder Alert:</strong> {alerts.map((a) => `${a.name} (${a.qty} ≤ ${a.reorderLevel})`).join(", ")}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={addItem} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900">Add Item to Catalog</div>
          <div className="grid grid-cols-2 gap-2">
            <Input required placeholder="SKU *" value={itemForm.sku} onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} />
            <Input required placeholder="Item Name *" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} />
            <Input placeholder="Warehouse" value={itemForm.warehouse} onChange={(e) => setItemForm({ ...itemForm, warehouse: e.target.value })} />
            <Input placeholder="Batch No" value={itemForm.batchNo} onChange={(e) => setItemForm({ ...itemForm, batchNo: e.target.value })} />
            <Input type="number" placeholder="Opening Qty" value={itemForm.qty} onChange={(e) => setItemForm({ ...itemForm, qty: Number(e.target.value) })} />
            <Input type="number" placeholder="Valuation Rate ₹" value={itemForm.valuationRate} onChange={(e) => setItemForm({ ...itemForm, valuationRate: Number(e.target.value) })} />
          </div>
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Add Item</Button>
        </form>

        <form onSubmit={postEntry} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900">Post Stock Entry</div>
          <div className="grid grid-cols-2 gap-2">
            <select value={moveForm.entryType} onChange={(e) => setMoveForm({ ...moveForm, entryType: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="RECEIPT">Material Receipt</option>
              <option value="ISSUE">Material Issue</option>
              <option value="TRANSFER">Warehouse Transfer</option>
              <option value="REPACK">Repack</option>
              <option value="RECONCILIATION">Stock Reconciliation</option>
            </select>
            <select value={moveForm.itemSku} onChange={(e) => setMoveForm({ ...moveForm, itemSku: e.target.value })} className="h-9 border rounded px-2 bg-white">
              {items.map((i) => <option key={i._id} value={i.sku}>{i.sku} — {i.name}</option>)}
            </select>
            <Input placeholder="Target Warehouse" value={moveForm.targetWarehouse} onChange={(e) => setMoveForm({ ...moveForm, targetWarehouse: e.target.value })} />
            <Input type="number" placeholder="Qty" value={moveForm.qty} onChange={(e) => setMoveForm({ ...moveForm, qty: Number(e.target.value) })} />
          </div>
          <Button type="submit" size="sm">Post Stock Entry</Button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
          <div className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5"><Boxes className="h-4 w-4" /> Stock Balances ({items.length})</div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-2">SKU</th>
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2">Warehouse</th>
                <th className="py-2 pr-2">Batch</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2">Rate</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {items.map((i) => (
                <tr key={i._id}>
                  <td className="py-2 pr-2 font-mono">{i.sku}</td>
                  <td className="py-2 pr-2 font-medium">{i.name}</td>
                  <td className="py-2 pr-2 text-slate-500">{i.warehouse}</td>
                  <td className="py-2 pr-2 text-slate-500">{i.batchNo || "—"}</td>
                  <td className={`py-2 pr-2 font-semibold ${i.qty <= i.reorderLevel ? "text-red-600" : ""}`}>{i.qty} {i.uom}</td>
                  <td className="py-2">₹{i.valuationRate.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
          <div className="text-sm font-semibold text-slate-900 mb-2">Stock Ledger Entries</div>
          <div className="space-y-2 text-xs">
            {entries.map((e) => (
              <div key={e._id} className="p-2 border rounded flex justify-between">
                <div>
                  <span className="font-mono text-slate-500">{e.entryNumber}</span> · <strong>{e.entryType}</strong>
                  <div className="text-slate-700">{e.itemName} (×{e.qty}) → {e.targetWarehouse}</div>
                </div>
                <span className="font-semibold">₹{e.valuationAmount.toLocaleString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
