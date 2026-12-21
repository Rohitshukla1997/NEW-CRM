"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Landmark, Pencil, Plus, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type CashBank = { _id: string; name: string; kind: "CASH" | "BANK"; bankName: string; accountNo: string; ifsc: string; openingBalance: number; currentBalance: number; reconciledBalance?: number };
type ReconEntry = { _id: string; referenceNo: string; bookDate: string; bankDate?: string | null; amount: number; status: "PENDING" | "CLEARED" | "BOUNCED"; notes: string };
const EMPTY = { name: "", kind: "CASH" as "CASH" | "BANK", bankName: "", accountNo: "", ifsc: "", openingBalance: 0 };

export default function MargCashBankPage() {
  const [rows, setRows] = useState<CashBank[]>([]);
  const [reconRows, setReconRows] = useState<ReconEntry[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setReconRows([]);
      return;
    }
    const [res, rRes] = await Promise.all([
      fetch(`/api/v1/marg/cash-bank?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/cash-bank/reconcile?companyId=${activeCompanyId}`),
    ]);
    const [json, rJson] = await Promise.all([res.json(), rRes.json()]);
    if (res.ok) setRows(json.data || []);
    if (rRes.ok) setReconRows(rJson.data || []);
  }, [activeCompanyId]);

  const reconcile = async (id: string, status: "CLEARED" | "BOUNCED") => {
    if (!activeCompanyId) return;
    const res = await fetch("/api/v1/marg/cash-bank/reconcile", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: activeCompanyId, id, status }),
    });
    if (!res.ok) return toast.error("Failed to reconcile");
    toast.success(`Marked ${status.toLowerCase()}`);
    load();
  };

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setOpen(true);
  };

  const openEdit = (r: CashBank) => {
    setEditId(r._id);
    setForm({ name: r.name, kind: r.kind, bankName: r.bankName, accountNo: r.accountNo, ifsc: r.ifsc, openingBalance: r.openingBalance });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    const res = await fetch("/api/v1/marg/cash-bank", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : { ...form, companyId: activeCompanyId }),
    });
    if (!res.ok) return toast.error("Failed to save account");
    toast.success(editId ? "Account updated" : "Cash/Bank account created");
    setOpen(false);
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
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">7. Cash & Bank Accounts</h1>
          <p className="text-xs text-slate-500">Manage Cash-in-Hand and Bank accounts with live balances.</p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Cash / Bank
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Account Name</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Bank / A/C No</th>
              <th className="py-2.5 px-3">Opening Balance</th>
              <th className="py-2.5 px-3">Current Balance</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={6} className="py-8 text-center text-slate-400">No Cash/Bank accounts yet. Click Add Cash / Bank.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-medium text-slate-900 flex items-center gap-1.5"><Landmark className="h-3.5 w-3.5 text-slate-400" /> {r.name}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.kind}</span></td>
                <td className="py-2.5 px-3 text-slate-500">{r.bankName || "—"} {r.accountNo ? `· ${r.accountNo}` : ""}</td>
                <td className="py-2.5 px-3">₹{r.openingBalance.toLocaleString()}</td>
                <td className="py-2.5 px-3 font-bold text-emerald-700">₹{r.currentBalance.toLocaleString()}</td>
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

      {reconRows.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-3 py-2.5 bg-slate-50 border-b text-xs font-semibold text-slate-700">
            Bank Reconciliation Register
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b text-left text-slate-600">
              <tr>
                <th className="py-2 px-3">Book Date</th>
                <th className="py-2 px-3">Ref #</th>
                <th className="py-2 px-3">Notes</th>
                <th className="py-2 px-3">Amount</th>
                <th className="py-2 px-3">Status</th>
                <th className="py-2 px-3 text-right">Reconcile</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {reconRows.map((rec) => (
                <tr key={rec._id} className="hover:bg-slate-50">
                  <td className="py-2 px-3">{new Date(rec.bookDate).toLocaleDateString()}</td>
                  <td className="py-2 px-3 font-mono">{rec.referenceNo || "—"}</td>
                  <td className="py-2 px-3 text-slate-600">{rec.notes}</td>
                  <td className={`py-2 px-3 font-semibold ${rec.amount >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                    ₹{Math.abs(rec.amount).toLocaleString()}
                  </td>
                  <td className="py-2 px-3">
                    <span className={`px-2 py-0.5 rounded text-[10px] ${rec.status === "CLEARED" ? "bg-emerald-50 text-emerald-700" : rec.status === "BOUNCED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                      {rec.status}
                    </span>
                  </td>
                  <td className="py-2 px-3 text-right">
                    {rec.status === "PENDING" && (
                      <div className="inline-flex gap-1">
                        <Button variant="outline" size="sm" className="h-6 px-2 text-emerald-700" onClick={() => reconcile(rec._id, "CLEARED")}>
                          <CheckCircle2 className="h-3 w-3 mr-1" /> Clear
                        </Button>
                        <Button variant="outline" size="sm" className="h-6 px-2 text-red-600" onClick={() => reconcile(rec._id, "BOUNCED")}>
                          <XCircle className="h-3 w-3 mr-1" /> Bounce
                        </Button>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Cash / Bank Account" : "Add Cash / Bank Account"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div><Label className="text-xs">Account Name *</Label><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div>
              <Label className="text-xs">Account Type</Label>
              <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value as "CASH" | "BANK" })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="CASH">Cash-in-Hand</option>
                <option value="BANK">Bank Account</option>
              </select>
            </div>
            <div><Label className="text-xs">Bank Name</Label><Input value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} /></div>
            <div><Label className="text-xs">Account No</Label><Input value={form.accountNo} onChange={(e) => setForm({ ...form, accountNo: e.target.value })} /></div>
            <div><Label className="text-xs">IFSC Code</Label><Input value={form.ifsc} onChange={(e) => setForm({ ...form, ifsc: e.target.value })} /></div>
            <div><Label className="text-xs">Opening Balance ₹</Label><Input type="number" value={form.openingBalance || ""} onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })} /></div>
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
