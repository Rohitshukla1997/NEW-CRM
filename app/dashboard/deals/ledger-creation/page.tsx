"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { LinkFieldSelect } from "@/components/ui/link-field-select";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string; group: "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR"; mobile: string; email: string; gstin: string; address: string; city: string; creditLimit: number };
const EMPTY = { name: "", group: "SUNDRY_DEBTOR" as "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR", mobile: "", email: "", gstin: "", address: "", city: "", creditLimit: "" };

export default function MargLedgerCreationPage() {
  const [rows, setRows] = useState<Ledger[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      return;
    }
    const res = await fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`);
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, [activeCompanyId]);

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
    setForm({
      name: r.name,
      group: r.group,
      mobile: r.mobile,
      email: r.email,
      gstin: r.gstin,
      address: r.address,
      city: r.city,
      creditLimit: r.creditLimit ? String(r.creditLimit) : "",
    });
    setOpen(true);
  };

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    if (!form.name.trim()) return toast.error("Party name is required");
    setSubmitting(true);
    try {
      const payload = { ...form, creditLimit: Number(form.creditLimit || 0) };
      const res = await fetch("/api/v1/marg/ledgers", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editId ? { id: editId, ...payload } : { ...payload, companyId: activeCompanyId }),
      });
      if (!res.ok) return toast.error("Failed to save ledger");
      toast.success(editId ? "Ledger updated" : "Party ledger created");
      setOpen(false);
      setForm(EMPTY);
      setEditId(null);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/ledgers?id=${id}`, { method: "DELETE" });
    toast.success("Ledger deleted");
    load();
  };

  return (
    <div className="space-y-4">
      {!open ? (
        <>
          <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">8. Ledger Creation (Customers &amp; Suppliers)</h1>
              <p className="text-xs text-slate-500">Create and manage Sundry Debtors (Customers) and Sundry Creditors (Suppliers).</p>
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Ledger
            </Button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3 border-r border-slate-200">Party Name</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Group</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Contact</th>
              <th className="py-2.5 px-3 border-r border-slate-200">City</th>
              <th className="py-2.5 px-3 border-r border-slate-200">GSTIN</th>
              <th className="py-2.5 px-3 text-center whitespace-nowrap w-[110px]">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">No ledgers yet. Click Add Ledger to create one.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-medium text-slate-900 border-r border-slate-200">
                  <div className="flex items-center gap-1.5">
                    <Users className="h-3.5 w-3.5 text-slate-400" /> {r.name}
                  </div>
                </td>
                <td className="py-2.5 px-3 border-r border-slate-200"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.group === "SUNDRY_DEBTOR" ? "Customer (Debtor)" : "Supplier (Creditor)"}</span></td>
                <td className="py-2.5 px-3 text-slate-500 font-mono border-r border-slate-200">{r.mobile || "—"}</td>
                <td className="py-2.5 px-3 text-slate-500 border-r border-slate-200">{r.city || "—"}</td>
                <td className="py-2.5 px-3 font-mono border-r border-slate-200">{r.gstin || "—"}</td>
                <td className="py-2.5 px-3 text-center whitespace-nowrap">
                  <div className="inline-flex items-center justify-center gap-1.5">
                    <IconTooltip label="Edit Ledger">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Edit Ledger"
                        className="h-7 px-2"
                        onClick={() => openEdit(r)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                    </IconTooltip>
                    <IconTooltip label="Delete Ledger">
                      <Button
                        variant="outline"
                        size="sm"
                        aria-label="Delete Ledger"
                        className="h-7 px-2 text-red-600 hover:text-red-700"
                        onClick={() => remove(r._id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </IconTooltip>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
        </>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Full-page Header (matching Company Profile & Sales Bill Forms) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 px-2.5">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {editId ? `Edit Party Ledger${form.name ? `: ${form.name}` : ""}` : "New Party Ledger"}
                </h1>
                <p className="text-xs text-slate-500">
                  Configure customer or supplier profile, GST details, contact info, and address.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={submitting} onClick={() => submit()}>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Ledger" : "Save Ledger"}
              </Button>
            </div>
          </div>

          {/* Full-page Form Card */}
          <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="space-y-6 p-4 sm:p-6">
              {/* Party & Tax Details */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-900">Party Details</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <Label className="mb-1.5 block text-xs">
                      Party Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value.toUpperCase() })}
                      placeholder="Enter customer or supplier name"
                      className="h-9 text-xs uppercase"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Account Group</Label>
                    <LinkFieldSelect
                      value={form.group}
                      onChange={(value) => {
                        if (value) setForm({ ...form, group: value as typeof form.group });
                      }}
                      options={[
                        { value: "SUNDRY_DEBTOR", label: "Sundry Debtor (Customer)" },
                        { value: "SUNDRY_CREDITOR", label: "Sundry Creditor (Supplier)" },
                      ]}
                      placeholder="Select account group..."
                      entityLabel="Account Group"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">GSTIN</Label>
                    <Input
                      value={form.gstin}
                      onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                      placeholder="15-char GSTIN"
                      maxLength={15}
                      className="h-9 font-mono text-xs uppercase"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Credit Limit (₹)</Label>
                    <Input
                      type="number"
                      min={0}
                      placeholder="0"
                      value={form.creditLimit}
                      onChange={(e) => setForm({ ...form, creditLimit: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                </div>
              </div>

              {/* Contact & Address */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">Contact &amp; Address</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <Label className="mb-1.5 block text-xs">Mobile</Label>
                    <Input
                      value={form.mobile}
                      onChange={(e) => setForm({ ...form, mobile: e.target.value })}
                      placeholder="Phone number"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Email</Label>
                    <Input
                      type="email"
                      value={form.email}
                      onChange={(e) => setForm({ ...form, email: e.target.value })}
                      placeholder="Email address"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">City</Label>
                    <Input
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="City"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <Label className="mb-1.5 block text-xs">Address</Label>
                    <textarea
                      rows={3}
                      value={form.address}
                      onChange={(e) => setForm({ ...form, address: e.target.value })}
                      placeholder="Street address, landmark, postal code..."
                      className="w-full rounded-lg border border-input bg-white px-3 py-2 text-xs outline-none transition-colors placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs">
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Ledger" : "Save Ledger"}
              </Button>
            </div>
          </form>

          <div className="text-xs text-slate-400">
            <button type="button" onClick={() => setOpen(false)} className="hover:text-slate-600 hover:underline">
              ← Back to Party Ledgers
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
