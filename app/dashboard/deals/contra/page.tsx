"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeftRight, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type CashBank = { _id: string; name: string; kind: string; currentBalance: number };
type Contra = { _id: string; contraNo: string; contraDate: string; fromAccountName: string; toAccountName: string; amount: number; referenceNo: string; narration: string };

export default function MargContraPage() {
  const [rows, setRows] = useState<Contra[]>([]);
  const [accounts, setAccounts] = useState<CashBank[]>([]);
  const [form, setForm] = useState({ fromAccountId: "", toAccountId: "", amount: 0, referenceNo: "", narration: "" });
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [cRes, aRes] = await Promise.all([fetch("/api/v1/marg/contra"), fetch("/api/v1/marg/cash-bank")]);
    const [cJ, aJ] = await Promise.all([cRes.json(), aRes.json()]);
    if (cRes.ok) setRows(cJ.data || []);
    if (aRes.ok) setAccounts(aJ.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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
      setEditId(null);
      setForm({ fromAccountId: "", toAccountId: "", amount: 0, referenceNo: "", narration: "" });
      load();
      return;
    }

    const fromAcc = accounts.find((a) => a._id === form.fromAccountId);
    const toAcc = accounts.find((a) => a._id === form.toAccountId);
    if (!fromAcc || !toAcc) return toast.error("Select both From and To accounts");

    const res = await fetch("/api/v1/marg/contra", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
    setForm({ fromAccountId: "", toAccountId: "", amount: 0, referenceNo: "", narration: "" });
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/contra?id=${id}`, { method: "DELETE" });
    toast.success("Contra deleted & balances reversed");
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">12. Contra Entry (Cash ↔ Bank)</h1>
        <p className="text-xs text-slate-500">Transfer funds between Cash-in-Hand and Bank Accounts (deposit, withdrawal, or bank-to-bank).</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <select disabled={!!editId} required value={form.fromAccountId} onChange={(e) => setForm({ ...form, fromAccountId: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="">From Account (Cr) *</option>
          {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
        </select>
        <select disabled={!!editId} required value={form.toAccountId} onChange={(e) => setForm({ ...form, toAccountId: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="">To Account (Dr) *</option>
          {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
        </select>
        <Input required type="number" min={1} placeholder="Amount ₹ *" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
        <Input placeholder="Reference / Slip #" value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} />
        <Input placeholder="Narration" value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} />
        <div className="col-span-2 sm:col-span-5 flex gap-2">
          <Button type="submit" size="sm"><ArrowLeftRight className="h-3.5 w-3.5 mr-1" /> {editId ? "Update Contra" : "Post Contra Entry"}</Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => setEditId(null)}>Cancel</Button>}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Contra #</th>
              <th className="py-2 pr-2">Date</th>
              <th className="py-2 pr-2">From (Cr)</th>
              <th className="py-2 pr-2">To (Dr)</th>
              <th className="py-2 pr-2">Amount</th>
              <th className="py-2 pr-2">Narration</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={7} className="py-6 text-center text-slate-400">No contra entries yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.contraNo}</td>
                <td className="py-2 pr-2">{new Date(r.contraDate).toLocaleDateString()}</td>
                <td className="py-2 pr-2 text-red-600">{r.fromAccountName}</td>
                <td className="py-2 pr-2 text-emerald-700 font-medium">{r.toAccountName}</td>
                <td className="py-2 pr-2 font-bold">₹{r.amount.toLocaleString()}</td>
                <td className="py-2 pr-2 text-slate-500">{r.narration || r.referenceNo || "—"}</td>
                <td className="py-2 flex gap-2">
                  <button onClick={() => { setEditId(r._id); setForm({ ...form, amount: r.amount, referenceNo: r.referenceNo, narration: r.narration }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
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
