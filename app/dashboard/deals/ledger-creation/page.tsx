"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Ledger = { _id: string; name: string; group: "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR"; mobile: string; email: string; gstin: string; address: string; city: string; creditLimit: number; openingBalance: number; openingType: "DR" | "CR" };

const EMPTY = { name: "", group: "SUNDRY_DEBTOR" as "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR", mobile: "", email: "", gstin: "", address: "", city: "", creditLimit: 0, openingBalance: 0, openingType: "DR" as "DR" | "CR" };

export default function MargLedgerCreationPage() {
  const [rows, setRows] = useState<Ledger[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/ledgers");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/ledgers", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    if (!res.ok) return toast.error("Failed to save ledger");
    toast.success(editId ? "Ledger updated" : "Party ledger created");
    setForm(EMPTY);
    setEditId(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/ledgers?id=${id}`, { method: "DELETE" });
    toast.success("Ledger deleted");
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">8. Ledger Creation (Customers & Suppliers)</h1>
        <p className="text-xs text-slate-500">Create and manage Sundry Debtors (Customers) and Sundry Creditors (Suppliers) with GSTIN & opening balances.</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
        <Input required placeholder="Party / Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value as typeof form.group })} className="h-9 border rounded px-2 bg-white">
          <option value="SUNDRY_DEBTOR">Sundry Debtor (Customer)</option>
          <option value="SUNDRY_CREDITOR">Sundry Creditor (Supplier)</option>
        </select>
        <Input placeholder="Mobile" value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} />
        <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input placeholder="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
        <Input placeholder="City" value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} />
        <Input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <Input type="number" placeholder="Credit Limit ₹" value={form.creditLimit || ""} onChange={(e) => setForm({ ...form, creditLimit: Number(e.target.value) })} />
        <Input type="number" placeholder="Opening Bal ₹" value={form.openingBalance || ""} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} />
        <select value={form.openingType} onChange={(e) => setForm({ ...form, openingType: e.target.value as "DR" | "CR" })} className="h-9 border rounded px-2 bg-white">
          <option value="DR">Dr (Receivable)</option>
          <option value="CR">Cr (Payable)</option>
        </select>
        <div className="col-span-2 sm:col-span-5 flex gap-2">
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> {editId ? "Update Ledger" : "Create Ledger"}</Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</Button>}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Party Name</th>
              <th className="py-2 pr-2">Group</th>
              <th className="py-2 pr-2">Mobile / City</th>
              <th className="py-2 pr-2">GSTIN</th>
              <th className="py-2 pr-2">Opening Bal</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">No party ledgers created yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-medium text-slate-900 flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2 pr-2"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.group === "SUNDRY_DEBTOR" ? "Customer (Debtor)" : "Supplier (Creditor)"}</span></td>
                <td className="py-2 pr-2 text-slate-500">{r.mobile || "—"} {r.city ? `· ${r.city}` : ""}</td>
                <td className="py-2 pr-2 font-mono">{r.gstin || "—"}</td>
                <td className="py-2 pr-2 font-semibold">₹{r.openingBalance.toLocaleString()} {r.openingType}</td>
                <td className="py-2 flex gap-2">
                  <button onClick={() => { setEditId(r._id); setForm({ name: r.name, group: r.group, mobile: r.mobile, email: r.email, gstin: r.gstin, address: r.address, city: r.city, creditLimit: r.creditLimit, openingBalance: r.openingBalance, openingType: r.openingType }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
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
