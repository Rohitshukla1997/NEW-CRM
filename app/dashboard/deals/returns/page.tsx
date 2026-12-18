"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Ledger = { _id: string; name: string };
type Item = { _id: string; name: string; saleRate: number; purchaseRate: number; gstPct: number };
type ReturnDoc = { _id: string; returnNo: string; returnType: "SALES_RETURN" | "PURCHASE_RETURN"; returnDate: string; ledgerName: string; totalAmount: number; reason: string; items: { itemName: string; qty: number }[] };

export default function MargReturnsPage() {
  const [rows, setRows] = useState<ReturnDoc[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [form, setForm] = useState({ returnType: "SALES_RETURN" as "SALES_RETURN" | "PURCHASE_RETURN", ledgerId: "", itemId: "", qty: 1, rate: 0, gstPct: 18, reason: "" });

  const load = useCallback(async () => {
    const [rRes, lRes, iRes] = await Promise.all([
      fetch("/api/v1/marg/returns"),
      fetch("/api/v1/marg/ledgers"),
      fetch("/api/v1/marg/items"),
    ]);
    const [rJ, lJ, iJ] = await Promise.all([rRes.json(), lRes.json(), iRes.json()]);
    if (rRes.ok) setRows(rJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (iRes.ok) setItems(iJ.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const party = ledgers.find((l) => l._id === form.ledgerId);
    const item = items.find((i) => i._id === form.itemId);
    if (!party || !item) return toast.error("Select Party Ledger and Item");

    const res = await fetch("/api/v1/marg/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        returnType: form.returnType,
        ledgerId: party._id,
        ledgerName: party.name,
        items: [{ itemId: item._id, itemName: item.name, qty: form.qty, rate: form.rate, gstPct: form.gstPct }],
        reason: form.reason,
      }),
    });
    if (!res.ok) return toast.error("Failed to create return");
    toast.success("Return note saved & stock adjusted");
    setForm({ ...form, qty: 1, reason: "" });
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/returns?id=${id}`, { method: "DELETE" });
    toast.success("Return deleted & stock reversed");
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">11. Purchase Return & Sales Return</h1>
        <p className="text-xs text-slate-500">Create Credit Notes (Sales Return) and Debit Notes (Purchase Return) with automatic inventory adjustment.</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
        <select value={form.returnType} onChange={(e) => setForm({ ...form, returnType: e.target.value as typeof form.returnType })} className="h-9 border rounded px-2 bg-white">
          <option value="SALES_RETURN">Sales Return (Credit Note)</option>
          <option value="PURCHASE_RETURN">Purchase Return (Debit Note)</option>
        </select>
        <select required value={form.ledgerId} onChange={(e) => setForm({ ...form, ledgerId: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="">Select Party *</option>
          {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
        </select>
        <select required value={form.itemId} onChange={(e) => {
          const it = items.find((x) => x._id === e.target.value);
          setForm({ ...form, itemId: e.target.value, rate: it ? (form.returnType === "SALES_RETURN" ? it.saleRate : it.purchaseRate) : 0, gstPct: it?.gstPct ?? 18 });
        }} className="h-9 border rounded px-2 bg-white">
          <option value="">Select Item *</option>
          {items.map((i) => <option key={i._id} value={i._id}>{i.name}</option>)}
        </select>
        <Input type="number" min={1} placeholder="Qty" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} />
        <Input type="number" placeholder="Rate ₹" value={form.rate || ""} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} />
        <Input placeholder="Reason" value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} />
        <div className="col-span-2 sm:col-span-6">
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Save Return Note</Button>
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Return #</th>
              <th className="py-2 pr-2">Type</th>
              <th className="py-2 pr-2">Party</th>
              <th className="py-2 pr-2">Items</th>
              <th className="py-2 pr-2">Total</th>
              <th className="py-2 pr-2">Reason</th>
              <th className="py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="py-6 text-center text-slate-400">No returns recorded yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.returnNo}</td>
                <td className="py-2 pr-2"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]"><RotateCcw className="h-3 w-3 inline mr-1" />{r.returnType}</span></td>
                <td className="py-2 pr-2 font-medium">{r.ledgerName}</td>
                <td className="py-2 pr-2">{r.items.map((x) => `${x.itemName}×${x.qty}`).join(", ")}</td>
                <td className="py-2 pr-2 font-semibold">₹{r.totalAmount.toLocaleString()}</td>
                <td className="py-2 pr-2 text-slate-500">{r.reason || "—"}</td>
                <td className="py-2"><button onClick={() => remove(r._id)} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
