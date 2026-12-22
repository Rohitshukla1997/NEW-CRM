"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Landmark, Link2, Loader2, Pencil, Plus, Star, Trash2, Wallet, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";
import { BANK_ACCOUNT_TYPES, BANK_ACCOUNT_TYPE_LABELS, type BankAccountTypeValue } from "@/lib/company/profile";

type LinkedBankAccount = {
  _id: string;
  companyId: string;
  accountHolderName: string;
  bankName: string;
  branchName: string;
  accountNumberLast4: string;
  accountNumberMasked: string;
  ifscCode: string;
  accountType: BankAccountTypeValue;
  isDefault: boolean;
};
type CashBank = {
  _id: string;
  name: string;
  kind: "CASH" | "BANK";
  bankName: string;
  accountNo: string;
  ifsc: string;
  openingBalance: number;
  currentBalance: number;
  reconciledBalance?: number;
  companyBankAccountId?: string | null;
  bankAccount?: LinkedBankAccount | null;
};
type ReconEntry = { _id: string; referenceNo: string; bookDate: string; bankDate?: string | null; amount: number; status: "PENDING" | "CLEARED" | "BOUNCED"; notes: string };
const EMPTY = {
  name: "",
  kind: "CASH" as "CASH" | "BANK",
  accountHolderName: "",
  bankName: "",
  branchName: "",
  accountNo: "",
  ifsc: "",
  bankAccountType: "CURRENT" as BankAccountTypeValue,
  openingBalance: 0,
};
const inr = (n: number) => `₹${(n || 0).toLocaleString("en-IN")}`;

export default function MargCashBankPage() {
  const [rows, setRows] = useState<CashBank[]>([]);
  const [reconRows, setReconRows] = useState<ReconEntry[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [revealingId, setRevealingId] = useState<string | null>(null);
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

  const editingLinked = Boolean(editId && rows.find((r) => r._id === editId)?.companyBankAccountId);
  const companyBanksHref = activeCompanyId ? `/dashboard/deals/company/${activeCompanyId}/edit?tab=banks` : null;

  const openEdit = (r: CashBank) => {
    setEditId(r._id);
    const b = r.bankAccount;
    setForm({
      name: r.name,
      kind: r.kind,
      accountHolderName: b?.accountHolderName || "",
      bankName: b?.bankName || r.bankName,
      branchName: b?.branchName || "",
      accountNo: r.accountNo,
      ifsc: b?.ifscCode || r.ifsc,
      bankAccountType: b?.accountType || "CURRENT",
      openingBalance: r.openingBalance,
    });
    setOpen(true);
  };

  const toggleReveal = async (b: LinkedBankAccount) => {
    if (revealed[b._id]) {
      setRevealed((prev) => {
        const next = { ...prev };
        delete next[b._id];
        return next;
      });
      return;
    }
    setRevealingId(b._id);
    try {
      const res = await fetch(`/api/v1/marg/companies/${b.companyId}/bank-accounts/${b._id}/reveal`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(json.error || "Failed to reveal account number");
      setRevealed((prev) => ({ ...prev, [b._id]: json.accountNumber }));
    } finally {
      setRevealingId(null);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    setSubmitting(true);
    const res = await fetch("/api/v1/marg/cash-bank", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(editId ? { id: editId, ...form } : { ...form, companyId: activeCompanyId }),
    }).finally(() => setSubmitting(false));
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return toast.error(json.error || "Failed to save account");
    }
    toast.success(editId ? "Account updated" : "Cash/Bank account created");
    setOpen(false);
    setForm(EMPTY);
    setEditId(null);
    setRevealed({});
    load();
  };

  const remove = async (id: string) => {
    const res = await fetch(`/api/v1/marg/cash-bank?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return toast.error(json.error || "Failed to delete account");
    }
    toast.success("Account deleted");
    load();
  };

  const closeForm = () => {
    setOpen(false);
    setEditId(null);
    setForm(EMPTY);
  };
  const selectCls =
    "h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";
  const saveLabel = editId ? "Update Account" : "Save Account";

  if (open) {
    return (
      <form onSubmit={submit} className="mx-auto max-w-5xl space-y-5 pb-10">
        {/* Full-page Header (matching Sales Bill form) */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Button type="button" variant="outline" size="sm" onClick={closeForm} className="h-8 px-2.5">
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-xl font-semibold text-slate-900">
                {editId ? "Edit Cash / Bank Account" : "New Cash / Bank Account"}
              </h1>
              <p className="text-xs text-slate-500">
                {form.kind === "BANK"
                  ? "Enter bank details and opening balance. Bank accounts stay in sync with the company profile."
                  : "Enter cash-in-hand account details and opening balance."}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={closeForm}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} {saveLabel}
            </Button>
          </div>
        </div>

        {/* Full-page Form Card */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
          <div className="space-y-6 p-4 sm:p-6">
            {/* Section 1: Account Details */}
            <div className="space-y-3">
              <h2 className="text-xs font-semibold text-slate-900">Account Details</h2>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <Label className="mb-1.5 block text-xs">
                    Account Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    required
                    value={form.name}
                    placeholder={form.kind === "BANK" ? "e.g. HDFC Bank - 9012" : "e.g. Cash in Hand"}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs">Account Type</Label>
                  <select
                    disabled={editingLinked}
                    value={form.kind}
                    onChange={(e) => setForm({ ...form, kind: e.target.value as "CASH" | "BANK" })}
                    className={selectCls}
                  >
                    <option value="CASH">Cash-in-Hand</option>
                    <option value="BANK">Bank Account</option>
                  </select>
                </div>
                <div>
                  <Label className="mb-1.5 block text-xs">Opening Balance (₹)</Label>
                  <Input
                    type="number"
                    value={form.openingBalance || ""}
                    placeholder="0"
                    onChange={(e) => setForm({ ...form, openingBalance: Number(e.target.value) })}
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Bank Details */}
            {form.kind === "BANK" && (
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xs font-semibold text-slate-900">Bank Details</h2>
                  {editingLinked && (
                    <span className="inline-flex items-center gap-1 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                      <Link2 className="h-2.5 w-2.5" /> Synced with company profile
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <Label className="mb-1.5 block text-xs">Account Holder</Label>
                    <Input
                      value={form.accountHolderName}
                      placeholder="Defaults to company name"
                      onChange={(e) => setForm({ ...form, accountHolderName: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">
                      Bank Name <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      required
                      value={form.bankName}
                      placeholder="e.g. HDFC Bank"
                      onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Branch</Label>
                    <Input
                      value={form.branchName}
                      placeholder="e.g. Dharampeth Branch"
                      onChange={(e) => setForm({ ...form, branchName: e.target.value })}
                      className="h-9 text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">
                      Account Number <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      required
                      value={form.accountNo}
                      placeholder="6 to 22 digits"
                      onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">
                      IFSC Code <span className="text-red-500">*</span>
                    </Label>
                    <Input
                      required
                      value={form.ifsc}
                      placeholder="e.g. HDFC0001234"
                      onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
                      className="h-9 font-mono text-xs uppercase"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Bank Account Type</Label>
                    <select
                      value={form.bankAccountType}
                      onChange={(e) => setForm({ ...form, bankAccountType: e.target.value as BankAccountTypeValue })}
                      className={selectCls}
                    >
                      {BANK_ACCOUNT_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <p className="text-[11px] text-slate-500">
                  {editingLinked
                    ? "Leave the masked account number as is, or enter the full new number to change it. Changes are saved to the company profile too."
                    : "This bank account will also be added to the company profile. Enter the full account number and a valid IFSC."}
                </p>
              </div>
            )}
          </div>

          {/* Footer Action Bar */}
          <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
            <Button type="button" variant="outline" size="sm" onClick={closeForm} className="h-8 text-xs">
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs">
              {saveLabel}
            </Button>
          </div>
        </div>

        <div className="text-xs text-slate-400">
          <button type="button" onClick={closeForm} className="hover:text-slate-600 hover:underline">
            ← Back to Cash &amp; Bank Accounts
          </button>
        </div>
      </form>
    );
  }

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">7. Cash & Bank Accounts</h1>
          <p className="text-xs text-slate-500">
            Manage Cash-in-Hand and Bank accounts with live balances. Bank accounts stay in sync with the
            {companyBanksHref ? (
              <Link href={companyBanksHref} className="ml-1 text-blue-600 hover:underline">company profile</Link>
            ) : (
              " company profile"
            )}
            .
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Cash / Bank
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Account Name</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Account Holder</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Bank</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Branch</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Account Number</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">IFSC</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5">Type</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5 text-center">Status</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5 text-right">Opening</th>
              <th className="whitespace-nowrap border-r border-slate-200 px-3 py-2.5 text-right">Current</th>
              <th className="whitespace-nowrap px-3 py-2.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.length === 0 ? (
              <tr><td colSpan={11} className="py-8 text-center text-slate-400">No Cash/Bank accounts yet. Click Add Cash / Bank.</td></tr>
            ) : rows.map((r) => {
              const b = r.bankAccount;
              const isBank = r.kind === "BANK";
              return (
                <tr key={r._id} className="hover:bg-slate-50">
                  <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-900">
                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                      {isBank ? <Landmark className="h-3.5 w-3.5 shrink-0 text-slate-400" /> : <Wallet className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
                      <span>{r.name}</span>
                    </div>
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-900">{b?.accountHolderName || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-800">{b?.bankName || r.bankName || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-slate-600">{b?.branchName || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-700">
                    {b ? (
                      <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span>{revealed[b._id] || b.accountNumberMasked}</span>
                        <button
                          type="button"
                          onClick={() => toggleReveal(b)}
                          disabled={revealingId === b._id}
                          title={revealed[b._id] ? "Hide account number" : "View account number"}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                        >
                          {revealingId === b._id ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : revealed[b._id] ? (
                            <EyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <Eye className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    ) : (
                      r.accountNo || "—"
                    )}
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-700">{b?.ifscCode || r.ifsc || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-slate-600 whitespace-nowrap">
                    {b ? BANK_ACCOUNT_TYPE_LABELS[b.accountType] || b.accountType : isBank ? "Bank" : "Cash-in-Hand"}
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-center">
                    <div className="inline-flex flex-wrap items-center justify-center gap-1">
                      {b?.isDefault && (
                        <Badge className="bg-emerald-600 text-[10px] hover:bg-emerald-600">
                          <Star className="mr-1 h-2.5 w-2.5 fill-current" /> Default
                        </Badge>
                      )}
                      {b ? (
                        <span title="Synced with company profile bank account" className="inline-flex items-center gap-0.5 rounded bg-blue-50 px-1.5 py-0.5 text-[10px] text-blue-700">
                          <Link2 className="h-2.5 w-2.5" /> Synced
                        </span>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </div>
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-right whitespace-nowrap">{inr(r.openingBalance)}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">{inr(r.currentBalance)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-center">
                    <div className="inline-flex items-center justify-center gap-1.5">
                      <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                    </div>
                  </td>
                </tr>
              );
            })}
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

    </div>
  );
}
