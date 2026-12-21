"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { setStoredMargCompanyId, toCompanySlug, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Company = { _id: string; companyCode: string; name: string; gstin: string; financialYear: string; state: string; address: string; phone: string; email: string };
const EMPTY = { companyCode: "", name: "", gstin: "", financialYear: "2026-2027", state: "", address: "", phone: "", email: "" };

export default function MargCompanyPage() {
  const [rows, setRows] = useState<Company[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { activeCompanyId, setActiveCompanyId, reloadCompanies } = useActiveMargCompany();

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/companies");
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

  const openEdit = (r: Company) => {
    setEditId(r._id);
    setForm({ companyCode: r.companyCode, name: r.name, gstin: r.gstin, financialYear: r.financialYear, state: r.state, address: r.address, phone: r.phone, email: r.email });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/marg/companies", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : form),
    });
    const json = await res.json();
    if (!res.ok) return toast.error("Failed to save company");
    toast.success(editId ? "Company updated" : "Company created");
    if (!editId && json.data?._id) {
      setStoredMargCompanyId(json.data._id);
    }
    setOpen(false);
    setForm(EMPTY);
    setEditId(null);
    load();
    reloadCompanies();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/companies?id=${id}`, { method: "DELETE" });
    toast.success("Company deleted");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">1. Company Creation</h1>
          <p className="text-xs text-slate-500">Manage business companies, GSTIN, and financial years.</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Company
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Code</th>
              <th className="py-2.5 px-3">Company Name</th>
              <th className="py-2.5 px-3">GSTIN</th>
              <th className="py-2.5 px-3">FY</th>
              <th className="py-2.5 px-3">State / Contact</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">No companies yet. Click Add Company to create one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.companyCode}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900 flex items-center gap-1.5"><Building2 className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2.5 px-3 font-mono">{r.gstin || "—"}</td>
                <td className="py-2.5 px-3">{r.financialYear}</td>
                <td className="py-2.5 px-3 text-slate-500">{r.state} {r.phone ? `· ${r.phone}` : ""}</td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex items-center gap-1.5">
                    <Link href={`/company-workspace/${toCompanySlug(r.name) || r._id}`}>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2.5 text-[11px] font-medium text-slate-800"
                        onClick={() => setActiveCompanyId(r._id)}
                      >
                        <Eye className="h-3.5 w-3.5 mr-1" /> View
                      </Button>
                    </Link>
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
            <DialogTitle>{editId ? "Edit Company" : "Add Company"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div><Label className="text-xs">Company Name *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label className="text-xs">Company Code</Label><Input placeholder="Auto" value={form.companyCode} onChange={(e) => setForm({ ...form, companyCode: e.target.value })} /></div>
            <div><Label className="text-xs">GSTIN</Label><Input value={form.gstin} onChange={(e) => setForm({ ...form, gstin: e.target.value })} /></div>
            <div><Label className="text-xs">Financial Year</Label><Input value={form.financialYear} onChange={(e) => setForm({ ...form, financialYear: e.target.value })} /></div>
            <div><Label className="text-xs">State</Label><Input value={form.state} onChange={(e) => setForm({ ...form, state: e.target.value })} /></div>
            <div><Label className="text-xs">Phone</Label><Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><Label className="text-xs">Email</Label><Input value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><Label className="text-xs">Address</Label><Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></div>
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
