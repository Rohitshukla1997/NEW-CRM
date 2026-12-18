"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Landmark, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type CashBank = { _id: string; name: string; kind: "CASH" | "BANK"; bankName: string; accountNo: string; ifsc: string; openingBalance: number; currentBalance: number };

const EMPTY = { name: "", kind: "CASH" as "CASH" | "BANK", bankName: "", accountNo: "", ifsc: "", openingBalance: 0 };

export default function MargCashBankPage() {
  const [rows, setRows] = useState<CashBank[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/cash-bank");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/cash-bank", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    if (!res.ok) return toast.error("Failed to save account");
    toast.success(editId ? "Account updated" : "Cash/Bank account created");
    setForm(EMPTY);
    setEditId(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/cash-bank?id=${id}`, { method: "DELETE" });
    toast.success("Account deleted");
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">7. Cash & Bank Accounts</h1>
        <p className="text-xs text-slate-500">Create Cash-in-Hand and Bank accounts; balances update automatically on Receipts, Payments, and Contra transfers.</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-xs">
        <Input required placeholder="Account Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "CASH" | "BANK" })} className="h-9 border rounded px-2 bg-white">
          <option value="CASH">Cash-in-Hand</option>
          <option value="BANK">Bank Account</option>
        </select>
        <Input placeholder="Bank Name" value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} />
        <Input placeholder="Account No" value={form.accountNo} onChange={(e) => setForm({ ...form, accountNo: e.target.value })} />
        <Input placeholder="IFSC Code" value={form.ifsc} onChange={(e) => setForm({ ...form, ifsc: e.target.value })} />
        <Input type="number" placeholder="Opening Bal ₹" value={form.openingBalance || ""} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} />
        <div className="col-span-2 sm:col-span-6 flex gap-2">
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> {editId ? "Update Account" : "Create Account"}</Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</Button>}
        </div>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {rows.map((r) => (
          <div key={r._id} className="bg-white border border-slate-200 rounded-lg p-4 text-xs space-y-2">
            <div className="flex justify-between items-start">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-slate-600" />
                <div>
                  <div className="font-semibold text-sm text-slate-900">{r.name}</div>
                  <div className="text-[11px] text-slate-500">{r.kind} {r.bankName ? `· ${r.bankName}` : ""}</div>
                </div>
              </div>
              <div className="flex gap-2">
                <button onClick={() => { setEditId(r._id); setForm({ name: r.name, kind: r.kind, bankName: r.bankName, accountNo: r.accountNo, ifsc: r.ifsc, openingBalance: r.openingBalance }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
                <button onClick={() => remove(r._id)} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
            <div className="pt-2 border-t flex justify-between items-center">
              <span className="text-slate-500">Current Balance</span>
              <span className="text-base font-bold text-emerald-700">₹{r.currentBalance.toLocaleString()}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
