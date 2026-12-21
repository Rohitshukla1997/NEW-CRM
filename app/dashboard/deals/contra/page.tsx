"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Ban, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type CashBank = { _id: string; name: string; currentBalance: number };
type Contra = { _id: string; contraNo: string; contraDate: string; status?: string; fromAccountName: string; toAccountName: string; amount: number; referenceNo: string; narration: string };

export default function MargContraPage() {
  const [rows, setRows] = useState<Contra[]>([]);
  const [accounts, setAccounts] = useState<CashBank[]>([]);
  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ fromAccountId: "", toAccountId: "", amount: 0, referenceNo: "", narration: "" });
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setAccounts([]);
      return;
    }
    const [cRes, aRes] = await Promise.all([
      fetch(`/api/v1/marg/contra?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/cash-bank?companyId=${activeCompanyId}`),
    ]);
    const [cJ, aJ] = await Promise.all([cRes.json(), aRes.json()]);
    if (cRes.ok) setRows(cJ.data || []);
    if (aRes.ok) setAccounts(aJ.data || []);
  }, [activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm({ fromAccountId: "", toAccountId: "", amount: 0, referenceNo: "", narration: "" });
    setOpen(true);
  };

  const openEdit = (r: Contra) => {
    setEditId(r._id);
    setForm({ ...form, amount: r.amount, referenceNo: r.referenceNo, narration: r.narration });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editId) {
      const res = await fetch("/api/v1/marg/contra", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editId, amount: form.amount, referenceNo: form.referenceNo, narration: form.narration }),
      });
      if (!res.ok) return toast.error("Failed to update contra");
      toast.success("Contra entry updated");
      setOpen(false);
      load();
      return;
    }

    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    const fromAcc = accounts.find((a) => a._id === form.fromAccountId);
    const toAcc = accounts.find((a) => a._id === form.toAccountId);
    if (!fromAcc || !toAcc) return toast.error("Select both From and To accounts");

    const res = await fetch("/api/v1/marg/contra", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: activeCompanyId,
        fromAccountId: fromAcc._id,
        fromAccountName: fromAcc.name,
        toAccountId: toAcc._id,
        toAccountName: toAcc.name,
        amount: form.amount,
        referenceNo: form.referenceNo,
        narration: form.narration,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to save contra");
    toast.success("Contra transfer posted & balances updated");
    setOpen(false);
    load();
  };

  const cancelContra = async (id: string) => {
    const res = await fetch("/api/v1/marg/contra", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "CANCEL" }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to cancel contra");
    toast.success("Contra cancelled & balances/journal reversed");
    load();
  };

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">12. Contra Entry (Cash ↔ Bank)</h1>
          <p className="text-xs text-slate-500">Transfer funds between Cash-in-Hand and Bank Accounts.</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Contra Entry
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Contra #</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">From (Cr)</th>
              <th className="py-2.5 px-3">To (Dr)</th>
              <th className="py-2.5 px-3">Amount</th>
              <th className="py-2.5 px-3">Narration</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No contra entries yet. Click Add Contra Entry.</td></tr>
            ) : rows.map((r) => {
              const st = r.status || "POSTED";
              return (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.contraNo}</td>
                <td className="py-2.5 px-3">{new Date(r.contraDate).toLocaleDateString()}</td>
                <td className="py-2.5 px-3 text-red-600">{r.fromAccountName}</td>
                <td className="py-2.5 px-3 text-emerald-700 font-medium">{r.toAccountName}</td>
                <td className="py-2.5 px-3 font-bold">₹{r.amount.toLocaleString()}</td>
                <td className="py-2.5 px-3 text-slate-500">{r.narration || r.referenceNo || "—"}</td>
                <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded text-[10px] ${st === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{st}</span></td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                    {st !== "CANCELLED" && (
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" title="Cancel & Reverse" onClick={() => cancelContra(r._id)}><Ban className="h-3.5 w-3.5" /></Button>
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
            <DialogTitle>{editId ? "Edit Contra Entry" : "Add Contra Entry"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <Label className="text-xs">From Account (Cr) *</Label>
              <select disabled={!!editId} required value={form.fromAccountId} onChange={(e) => setForm({ ...form, fromAccountId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Select From *</option>
                {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">To Account (Dr) *</Label>
              <select disabled={!!editId} required value={form.toAccountId} onChange={(e) => setForm({ ...form, toAccountId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Select To *</option>
                {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
              </select>
            </div>
            <div><Label className="text-xs">Amount ₹ *</Label><Input required type="number" min={1} value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Reference / Slip #</Label><Input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} /></div>
            <div className="col-span-2"><Label className="text-xs">Narration</Label><Input value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} /></div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Post Contra"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
