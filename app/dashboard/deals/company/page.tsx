"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Company = { _id: string; companyCode: string; name: string; gstin: string; financialYear: string; state: string; address: string; phone: string; email: string; isDefault: boolean };

const EMPTY = { companyCode: "", name: "", gstin: "", financialYear: "2026-2027", state: "", address: "", phone: "", email: "" };

export default function MargCompanyPage() {
  const [rows, setRows] = useState<Company[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/companies");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/companies", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    if (!res.ok) return toast.error("Failed to save company");
    toast.success(editId ? "Company updated" : "Company created");
    setForm(EMPTY);
    setEditId(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/companies?id=${id}`, { method: "DELETE" });
    toast.success("Company deleted");
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">1. Company Creation (Marg ERP)</h1>
        <p className="text-xs text-slate-500">Create, edit, and manage business companies, GSTIN, and financial years.</p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <Input required placeholder="Company Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Company Code (auto)" value={form.companyCode} onChange={(e) => setForm({ ...form, companyCode: e.target.value })} />
        <Input placeholder="GSTIN" value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} />
        <Input placeholder="Financial Year (2026-2027)" value={form.financialYear} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} />
        <Input placeholder="State" value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} />
        <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input placeholder="Address" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
        <div className="col-span-2 sm:col-span-4 flex gap-2">
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> {editId ? "Update Company" : "Create Company"}</Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => { setEditId(null); setForm(EMPTY); }}>Cancel</Button>}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 pr-2">Company Name</th>
              <th className="py-2 pr-2">GSTIN</th>
              <th className="py-2 pr-2">FY</th>
              <th className="py-2 pr-2">State / Contact</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-6 text-center text-slate-400">No companies created yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.companyCode}</td>
                <td className="py-2 pr-2 font-medium text-slate-900 flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2 pr-2 font-mono">{r.gstin || "—"}</td>
                <td className="py-2 pr-2">{r.financialYear}</td>
                <td className="py-2 pr-2 text-slate-500">{r.state} {r.phone ? `· ${r.phone}` : ""}</td>
                <td className="py-2 flex gap-2">
                  <button onClick={() => { setEditId(r._id); setForm({ companyCode: r.companyCode, name: r.name, gstin: r.gstin, financialYear: r.financialYear, state: r.state, address: r.address, phone: r.phone, email: r.email }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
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
