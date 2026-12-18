"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Ledger = { _id: string; name: string; group: "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR"; mobile: string; email: string; gstin: string; address: string; city: string; creditLimit: number; openingBalance: number; openingType: "DR" | "CR" };
const EMPTY = { name: "", group: "SUNDRY_DEBTOR" as "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR", mobile: "", email: "", gstin: "", address: "", city: "", creditLimit: 0, openingBalance: 0, openingType: "DR" as "DR" | "CR" };

export default function MargLedgerCreationPage() {
  const [rows, setRows] = useState<Ledger[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/ledgers");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setOpen(true);
  };

  const openEdit = (r: Ledger) => {
    setEditId(r._id);
    setForm({ name: r.name, group: r.group, mobile: r.mobile, email: r.email, gstin: r.gstin, address: r.address, city: r.city, creditLimit: r.creditLimit, openingBalance: r.openingBalance, openingType: r.openingType });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/ledgers", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    if (!res.ok) return toast.error("Failed to save ledger");
    toast.success(editId ? "Ledger updated" : "Party ledger created");
    setOpen(false);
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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">8. Ledger Creation (Customers & Suppliers)</h1>
          <p className="text-xs text-slate-500">Create and manage Sundry Debtors (Customers) and Sundry Creditors (Suppliers).</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Ledger
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Party Name</th>
              <th className="py-2.5 px-3">Group</th>
              <th className="py-2.5 px-3">Mobile / City</th>
              <th className="py-2.5 px-3">GSTIN</th>
              <th className="py-2.5 px-3">Opening Bal</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">No ledgers yet. Click Add Ledger to create one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-medium text-slate-900 flex items-center gap-1.5"><Users className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.group === "SUNDRY_DEBTOR" ? "Customer (Debtor)" : "Supplier (Creditor)"}</span></td>
                <td className="py-2.5 px-3 text-slate-500">{r.mobile || "—"} {r.city ? `· ${r.city}` : ""}</td>
                <td className="py-2.5 px-3 font-mono">{r.gstin || "—"}</td>
                <td className="py-2.5 px-3 font-semibold">₹{r.openingBalance.toLocaleString()} {r.openingType}</td>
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

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Party Ledger" : "Add Party Ledger"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div><Label className="text-xs">Party Name *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <Label className="text-xs">Account Group</Label>
              <select value={form.group} onChange={(e) => setForm({ ...form, group: e.target.value as typeof form.group })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="SUNDRY_DEBTOR">Sundry Debtor (Customer)</option>
                <option value="SUNDRY_CREDITOR">Sundry Creditor (Supplier)</option>
              </select>
            </div>
            <div><Label className="text-xs">Mobile</Label><Input value={form.mobile} onChange={(e) => setForm({ ...form, mobile: e.target.value })} /></div>
            <div><Label className="text-xs">Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label className="text-xs">GSTIN</Label><Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
            <div><Label className="text-xs">City</Label><Input value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} /></div>
            <div className="col-span-2"><Label className="text-xs">Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
            <div><Label className="text-xs">Opening Balance ₹</Label><Input type="number" value={form.openingBalance || ""} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} /></div>
            <div>
              <Label className="text-xs">Opening Type</Label>
              <select value={form.openingType} onChange={(e) => setForm({ ...form, openingType: e.target.value as "DR" | "CR" })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="DR">Dr (Receivable)</option>
                <option value="CR">Cr (Payable)</option>
              </select>
            </div>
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
