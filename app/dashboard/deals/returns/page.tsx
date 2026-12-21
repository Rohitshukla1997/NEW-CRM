"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Ban, Pencil, Plus, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string };
type Item = { _id: string; name: string; saleRate: number; purchaseRate: number; gstPct: number };
type ReturnDoc = { _id: string; returnNo: string; returnType: "SALES_RETURN" | "PURCHASE_RETURN"; returnDate: string; status?: string; ledgerName: string; totalAmount: number; reason: string; items: { itemName: string; qty: number }[] };

export default function MargReturnsPage() {
  const [rows, setRows] = useState<ReturnDoc[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ returnType: "SALES_RETURN" as "SALES_RETURN" | "PURCHASE_RETURN", ledgerId: "", itemId: "", qty: 1, rate: 0, gstPct: 18, reason: "" });
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setLedgers([]);
      setItems([]);
      return;
    }
    const [rRes, lRes, iRes] = await Promise.all([
      fetch(`/api/v1/marg/returns?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/items?companyId=${activeCompanyId}`),
    ]);
    const [rJ, lJ, iJ] = await Promise.all([rRes.json(), lRes.json(), iRes.json()]);
    if (rRes.ok) setRows(rJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (iRes.ok) setItems(iJ.data || []);
  }, [activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm({ returnType: "SALES_RETURN", ledgerId: "", itemId: "", qty: 1, rate: 0, gstPct: 18, reason: "" });
    setOpen(true);
  };

  const openEdit = (r: ReturnDoc) => {
    setEditId(r._id);
    setForm({ ...form, returnType: r.returnType, reason: r.reason });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editId) {
      const res = await fetch("/api/v1/marg/returns", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editId, reason: form.reason }),
      });
      if (!res.ok) return toast.error("Failed to update return");
      toast.success("Return updated");
      setOpen(false);
      load();
      return;
    }

    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    const party = ledgers.find((l) => l._id === form.ledgerId);
    const item = items.find((i) => i._id === form.itemId);
    if (!party || !item) return toast.error("Select Party Ledger and Item");

    const res = await fetch("/api/v1/marg/returns", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: activeCompanyId,
        returnType: form.returnType,
        ledgerId: party._id,
        ledgerName: party.name,
        items: [{ itemId: item._id, itemName: item.name, qty: form.qty, rate: form.rate, gstPct: form.gstPct }],
        reason: form.reason,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to create return");
    toast.success("Return note posted & stock/journal updated");
    setOpen(false);
    load();
  };

  const cancelReturn = async (id: string) => {
    const res = await fetch("/api/v1/marg/returns", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "CANCEL" }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to cancel return");
    toast.success("Return cancelled & stock/journal reversed");
    load();
  };

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">11. Purchase Return & Sales Return</h1>
          <p className="text-xs text-slate-500">Credit Notes (Sales Return) and Debit Notes (Purchase Return) with stock adjustment.</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Return Note
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Return #</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Party</th>
              <th className="py-2.5 px-3">Items</th>
              <th className="py-2.5 px-3">Total</th>
              <th className="py-2.5 px-3">Reason</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No returns yet. Click Add Return Note.</td></tr>
            ) : rows.map((r) => {
              const st = r.status || "POSTED";
              return (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.returnNo}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]"><RotateCcw className="h-3 w-3 inline mr-1" />{r.returnType}</span></td>
                <td className="py-2.5 px-3 font-medium">{r.ledgerName}</td>
                <td className="py-2.5 px-3">{r.items.map((x) => `${x.itemName}×${x.qty}`).join(", ")}</td>
                <td className="py-2.5 px-3 font-semibold">₹{r.totalAmount.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-slate-500">{r.reason || "—"}</td>
                <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded text-[10px] ${st === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{st}</span></td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                    {st !== "CANCELLED" && (
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" title="Cancel & Reverse" onClick={() => cancelReturn(r._id)}><Ban className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Return Note" : "Add Return Note"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            {!editId && (
              <>
                <div className="col-span-2">
                  <Label className="text-xs">Return Type</Label>
                  <select value={form.returnType} onChange={(e) => setForm({ ...form, returnType: e.target.value as typeof form.returnType })} className="w-full h-9 border rounded px-2 bg-white">
                    <option value="SALES_RETURN">Sales Return (Credit Note)</option>
                    <option value="PURCHASE_RETURN">Purchase Return (Debit Note)</option>
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Party Ledger *</Label>
                  <select required value={form.ledgerId} onChange={(e) => setForm({ ...form, ledgerId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                    <option value="">Select Party *</option>
                    {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
                  </select>
                </div>
                <div>
                  <Label className="text-xs">Item *</Label>
                  <select required value={form.itemId} onChange={(e) => {
                    const it = items.find((x) => x._id === e.target.value);
                    setForm({ ...form, itemId: e.target.value, rate: it ? (form.returnType === "SALES_RETURN" ? it.saleRate : it.purchaseRate) : 0, gstPct: it?.gstPct ?? 18 });
                  }} className="w-full h-9 border rounded px-2 bg-white">
                    <option value="">Select Item *</option>
                    {items.map((i) => <option key={i._id} value={i._id}>{i.name}</option>)}
                  </select>
                </div>
                <div><Label className="text-xs">Qty</Label><Input type="number" min={1} value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} /></div>
                <div><Label className="text-xs">Rate ₹</Label><Input type="number" value={form.rate || ""} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} /></div>
              </>
            )}
            <div className="col-span-2"><Label className="text-xs">Reason</Label><Input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} /></div>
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
