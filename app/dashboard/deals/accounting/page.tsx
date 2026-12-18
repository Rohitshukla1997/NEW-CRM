"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Account = { _id: string; code: string; name: string; rootType: string; company: string; costCenter: string; currency: string; balance: number };
type Journal = { _id: string; entryNumber: string; docType: string; company: string; party: string; accountName: string; debit: number; credit: number; taxRegion: string; taxAmount: number; reconciled: boolean; status: string };
type Reports = { profitAndLoss: { income: number; expense: number; netProfit: number }; balanceSheet: { assets: number; liabilities: number; equity: number }; trialBalance: { totalDebit: number; totalCredit: number } };

export default function ErpAccountingPage() {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [entries, setEntries] = useState<Journal[]>([]);
  const [reports, setReports] = useState<Reports | null>(null);
  const [tab, setTab] = useState<"LEDGER" | "COA" | "REPORTS">("LEDGER");

  const [accForm, setAccForm] = useState({ code: "", name: "", rootType: "ASSET", company: "NovaCorp HQ", costCenter: "Main - HQ", balance: 0 });
  const [jForm, setJForm] = useState({ docType: "SALES_INVOICE", company: "NovaCorp HQ", party: "", accountName: "Cash & Bank", debit: 0, credit: 0, taxRegion: "INDIA_GST", taxAmount: 0 });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/accounting");
    const json = await res.json();
    if (res.ok) {
      setAccounts(json.accounts || []);
      setEntries(json.entries || []);
      setReports(json.reports || null);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "ACCOUNT", ...accForm }),
    });
    if (res.ok) {
      toast.success("Account added to Chart of Accounts");
      setAccForm({ code: "", name: "", rootType: "ASSET", company: "NovaCorp HQ", costCenter: "Main - HQ", balance: 0 });
      load();
    }
  };

  const addEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/accounting", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(jForm),
    });
    if (res.ok) {
      toast.success("Accounting entry posted");
      setJForm({ docType: "SALES_INVOICE", company: "NovaCorp HQ", party: "", accountName: "Cash & Bank", debit: 0, credit: 0, taxRegion: "INDIA_GST", taxAmount: 0 });
      load();
    }
  };

  const toggleReconcile = async (j: Journal) => {
    await fetch("/api/v1/erp/accounting", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: j._id, reconciled: !j.reconciled, status: j.status }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Accounting & General Ledger</h1>
          <p className="text-xs text-slate-500">
            Multi-company GL, Chart of Accounts, Billing & Subscriptions, Bank Reconciliation, Regional Taxes (GST/VAT/ZATCA), and Financial Reports.
          </p>
        </div>
        <div className="flex gap-1 bg-slate-100 p-1 rounded-lg text-xs">
          {(["LEDGER", "COA", "REPORTS"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-md font-medium ${tab === t ? "bg-white shadow-sm text-slate-900" : "text-slate-600"}`}>
              {t === "LEDGER" ? "GL & Billing" : t === "COA" ? "Chart of Accounts" : "Financial Reports"}
            </button>
          ))}
        </div>
      </div>

      {tab === "LEDGER" && (
        <div className="space-y-4">
          <form onSubmit={addEntry} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
            <select value={jForm.docType} onChange={(e) => setJForm({ ...jForm, docType: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="SALES_INVOICE">Sales Invoice</option>
              <option value="PURCHASE_INVOICE">Purchase Invoice</option>
              <option value="JOURNAL">Journal Entry</option>
              <option value="PAYMENT">Payment Entry</option>
              <option value="SUBSCRIPTION">Subscription</option>
              <option value="DEFERRED">Deferred Acc.</option>
            </select>
            <Input placeholder="Company" value={jForm.company} onChange={(e) => setJForm({ ...jForm, company: e.target.value })} />
            <Input placeholder="Party / Customer" value={jForm.party} onChange={(e) => setJForm({ ...jForm, party: e.target.value })} />
            <select value={jForm.accountName} onChange={(e) => setJForm({ ...jForm, accountName: e.target.value })} className="h-9 border rounded px-2 bg-white">
              {accounts.map((a) => <option key={a._id} value={a.name}>{a.name}</option>)}
            </select>
            <Input type="number" placeholder="Debit ₹" value={jForm.debit} onChange={(e) => setJForm({ ...jForm, debit: Number(e.target.value) })} />
            <Input type="number" placeholder="Credit ₹" value={jForm.credit} onChange={(e) => setJForm({ ...jForm, credit: Number(e.target.value) })} />
            <select value={jForm.taxRegion} onChange={(e) => setJForm({ ...jForm, taxRegion: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="NONE">No Tax</option>
              <option value="INDIA_GST">India GST</option>
              <option value="UAE_VAT">UAE VAT</option>
              <option value="SAUDI_ZATCA">Saudi ZATCA</option>
              <option value="TDS_TCS">TDS / TCS</option>
            </select>
            <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Post</Button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-slate-500">
                  <th className="py-2 pr-2">Entry #</th>
                  <th className="py-2 pr-2">Type</th>
                  <th className="py-2 pr-2">Company / Party</th>
                  <th className="py-2 pr-2">Account</th>
                  <th className="py-2 pr-2">Debit</th>
                  <th className="py-2 pr-2">Credit</th>
                  <th className="py-2 pr-2">Tax</th>
                  <th className="py-2">Bank Rec.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {entries.map((e) => (
                  <tr key={e._id}>
                    <td className="py-2 pr-2 font-mono">{e.entryNumber}</td>
                    <td className="py-2 pr-2">{e.docType}</td>
                    <td className="py-2 pr-2">{e.company} {e.party ? `· ${e.party}` : ""}</td>
                    <td className="py-2 pr-2">{e.accountName}</td>
                    <td className="py-2 pr-2">₹{e.debit.toLocaleString()}</td>
                    <td className="py-2 pr-2">₹{e.credit.toLocaleString()}</td>
                    <td className="py-2 pr-2 text-[11px]">{e.taxRegion}</td>
                    <td className="py-2">
                      <button onClick={() => toggleReconcile(e)} className={`px-2 py-0.5 rounded border text-[10px] ${e.reconciled ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-600"}`}>
                        <CheckCircle2 className="h-3 w-3 inline mr-1" />{e.reconciled ? "Reconciled" : "Reconcile"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "COA" && (
        <div className="space-y-4">
          <form onSubmit={addAccount} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
            <Input required placeholder="Code (e.g. 4200)" value={accForm.code} onChange={(e) => setAccForm({ ...accForm, code: e.target.value })} />
            <Input required placeholder="Account Name" value={accForm.name} onChange={(e) => setAccForm({ ...accForm, name: e.target.value })} />
            <select value={accForm.rootType} onChange={(e) => setAccForm({ ...accForm, rootType: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="ASSET">ASSET</option>
              <option value="LIABILITY">LIABILITY</option>
              <option value="EQUITY">EQUITY</option>
              <option value="INCOME">INCOME</option>
              <option value="EXPENSE">EXPENSE</option>
            </select>
            <Input placeholder="Cost Center" value={accForm.costCenter} onChange={(e) => setAccForm({ ...accForm, costCenter: e.target.value })} />
            <Input type="number" placeholder="Opening Balance" value={accForm.balance} onChange={(e) => setAccForm({ ...accForm, balance: Number(e.target.value) })} />
            <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Add Account</Button>
          </form>

          <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-slate-500">
                  <th className="py-2 pr-2">Code</th>
                  <th className="py-2 pr-2">Account</th>
                  <th className="py-2 pr-2">Root Type</th>
                  <th className="py-2 pr-2">Cost Center</th>
                  <th className="py-2">Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {accounts.map((a) => (
                  <tr key={a._id}>
                    <td className="py-2 pr-2 font-mono">{a.code}</td>
                    <td className="py-2 pr-2 font-medium text-slate-900">{a.name}</td>
                    <td className="py-2 pr-2">{a.rootType}</td>
                    <td className="py-2 pr-2 text-slate-500">{a.costCenter}</td>
                    <td className="py-2 font-semibold">₹{a.balance.toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === "REPORTS" && reports && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5"><BookOpen className="h-4 w-4" /> Profit & Loss</div>
            <div className="flex justify-between"><span>Total Income</span><strong>₹{reports.profitAndLoss.income.toLocaleString()}</strong></div>
            <div className="flex justify-between"><span>Total Expense</span><strong>₹{reports.profitAndLoss.expense.toLocaleString()}</strong></div>
            <div className="flex justify-between border-t pt-2 text-emerald-700"><span>Net Profit</span><strong>₹{reports.profitAndLoss.netProfit.toLocaleString()}</strong></div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-sm text-slate-900">Balance Sheet</div>
            <div className="flex justify-between"><span>Total Assets</span><strong>₹{reports.balanceSheet.assets.toLocaleString()}</strong></div>
            <div className="flex justify-between"><span>Total Liabilities</span><strong>₹{reports.balanceSheet.liabilities.toLocaleString()}</strong></div>
            <div className="flex justify-between border-t pt-2"><span>Total Equity</span><strong>₹{reports.balanceSheet.equity.toLocaleString()}</strong></div>
          </div>
          <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-sm text-slate-900">Trial Balance</div>
            <div className="flex justify-between"><span>Total Debits</span><strong>₹{reports.trialBalance.totalDebit.toLocaleString()}</strong></div>
            <div className="flex justify-between"><span>Total Credits</span><strong>₹{reports.trialBalance.totalCredit.toLocaleString()}</strong></div>
          </div>
        </div>
      )}
    </div>
  );
}
