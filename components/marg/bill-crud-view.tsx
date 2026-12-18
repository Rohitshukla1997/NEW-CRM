"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Ledger = { _id: string; name: string; group: string };
type Item = { _id: string; code: string; name: string; purchaseRate: number; saleRate: number; gstPct: number; currentStock: number };
type Bill = {
  _id: string;
  billNo: string;
  billDate: string;
  ledgerId: string;
  ledgerName: string;
  items: { itemName: string; qty: number; rate: number; gstPct: number; amount: number }[];
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: string;
  notes: string;
};

export function MargBillCrudView({ billType }: { billType: "SALES" | "PURCHASE" }) {
  const isSales = billType === "SALES";
  const [bills, setBills] = useState<Bill[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [ledgerId, setLedgerId] = useState("");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<{ itemId: string; itemName: string; code: string; qty: number; rate: number; discountPct: number; gstPct: number }[]>([]);

  const load = useCallback(async () => {
    const [bRes, lRes, iRes] = await Promise.all([
      fetch(`/api/v1/marg/bills?billType=${billType}`),
      fetch("/api/v1/marg/ledgers"),
      fetch("/api/v1/marg/items"),
    ]);
    const [bJson, lJson, iJson] = await Promise.all([bRes.json(), lRes.json(), iRes.json()]);
    if (bRes.ok) setBills(bJson.data || []);
    if (lRes.ok) setLedgers(lJson.data || []);
    if (iRes.ok) setItems(iJson.data || []);
  }, [billType]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setLedgerId("");
    setBillDate(new Date().toISOString().slice(0, 10));
    setNotes("");
    const first = items[0];
    setLines(
      first
        ? [{ itemId: first._id, itemName: first.name, code: first.code, qty: 1, rate: isSales ? first.saleRate : first.purchaseRate, discountPct: 0, gstPct: first.gstPct }]
        : []
    );
    setOpen(true);
  };

  const openEdit = (b: Bill) => {
    setEditId(b._id);
    setLedgerId(b.ledgerId);
    setBillDate(b.billDate.slice(0, 10));
    setNotes(b.notes);
    setLines([]);
    setOpen(true);
  };

  const addLine = () => {
    const first = items[0];
    setLines((prev) => [
      ...prev,
      {
        itemId: first?._id || "",
        itemName: first?.name || "",
        code: first?.code || "",
        qty: 1,
        rate: first ? (isSales ? first.saleRate : first.purchaseRate) : 0,
        discountPct: 0,
        gstPct: first?.gstPct ?? 18,
      },
    ]);
  };

  const selectLineItem = (idx: number, itemId: string) => {
    const found = items.find((i) => i._id === itemId);
    if (!found) return;
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? { ...l, itemId: found._id, itemName: found.name, code: found.code, rate: isSales ? found.saleRate : found.purchaseRate, gstPct: found.gstPct }
          : l
      )
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const party = ledgers.find((l) => l._id === ledgerId);
    if (!party) return toast.error("Select a Party / Customer Ledger");

    if (editId) {
      const res = await fetch("/api/v1/marg/bills", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editId, ledgerId: party._id, ledgerName: party.name, billDate, notes }),
      });
      if (!res.ok) return toast.error("Failed to update bill");
      toast.success("Bill updated");
      setOpen(false);
      load();
      return;
    }

    if (lines.length === 0) return toast.error("Add at least one item line");
    const res = await fetch("/api/v1/marg/bills", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ billType, billDate, ledgerId: party._id, ledgerName: party.name, items: lines, notes }),
    });
    if (!res.ok) return toast.error("Failed to create bill");
    toast.success(`${isSales ? "Sales" : "Purchase"} Bill created & stock updated`);
    setOpen(false);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/bills?id=${id}`, { method: "DELETE" });
    toast.success("Bill deleted & stock reversed");
    load();
  };

  const estTotal = lines.reduce((s, l) => {
    const base = l.qty * l.rate * (1 - l.discountPct / 100);
    return s + Math.round(base * (1 + l.gstPct / 100));
  }, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {isSales ? "2. Sales Bill (Invoice)" : "3. Purchase Bill (Inward)"}
          </h1>
          <p className="text-xs text-slate-500">
            {isSales ? "Sales Bills linked to Customer Ledgers & Item Master." : "Purchase Bills linked to Supplier Ledgers & Item Master."}
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add {isSales ? "Sales" : "Purchase"} Bill
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Bill #</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Party</th>
              <th className="py-2.5 px-3">Items</th>
              <th className="py-2.5 px-3">Total</th>
              <th className="py-2.5 px-3">Paid/Recd</th>
              <th className="py-2.5 px-3">Balance</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {bills.length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">No bills yet. Click Add {isSales ? "Sales" : "Purchase"} Bill.</td></tr>
            ) : bills.map((b) => (
              <tr key={b._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{b.billNo}</td>
                <td className="py-2.5 px-3">{new Date(b.billDate).toLocaleDateString()}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900">{b.ledgerName}</td>
                <td className="py-2.5 px-3 text-slate-500">{b.items.map((x) => `${x.itemName}×${x.qty}`).join(", ")}</td>
                <td className="py-2.5 px-3 font-semibold">₹{b.grandTotal.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-emerald-700">₹{b.paidAmount.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-red-600 font-semibold">₹{b.balanceDue.toLocaleString()}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{b.paymentStatus}</span></td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(b)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(b._id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? `Edit ${isSales ? "Sales" : "Purchase"} Bill` : `Add ${isSales ? "Sales" : "Purchase"} Bill`}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <Label className="text-xs">Party Ledger *</Label>
                <select required value={ledgerId} onChange={(e) => setLedgerId(e.target.value)} className="w-full h-9 border rounded px-2 bg-white">
                  <option value="">Select Party *</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>{l.name}</option>
                  ))}
                </select>
              </div>
              <div><Label className="text-xs">Bill Date</Label><Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} /></div>
              <div><Label className="text-xs">Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            </div>

            {!editId && (
              <div className="space-y-2 border-t pt-3">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-700">Item Lines</span>
                  <Button type="button" variant="outline" size="sm" onClick={addLine}><Plus className="h-3.5 w-3.5 mr-1" /> Add Item</Button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-6 gap-2 items-center">
                    <select value={l.itemId} onChange={(e) => selectLineItem(idx, e.target.value)} className="h-8 border rounded px-2 bg-white col-span-2">
                      {items.map((it) => <option key={it._id} value={it._id}>{it.name} ({it.currentStock})</option>)}
                    </select>
                    <Input type="number" min={1} placeholder="Qty" value={l.qty} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="Rate" value={l.rate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="GST%" value={l.gstPct} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstPct: Number(e.target.value) } : x)))} className="h-8" />
                    <Button type="button" variant="ghost" size="sm" className="h-8 text-red-500" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                ))}
                {lines.length > 0 && <div className="text-right font-bold text-sm">Total: ₹{estTotal.toLocaleString()}</div>}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update Bill" : "Save Bill"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
