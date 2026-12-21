"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Ban,
  CheckCircle2,
  Download,
  FileCheck2,
  FileSpreadsheet,
  Paperclip,
  Plus,
  ReceiptText,
  Send,
  Trash2,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";
import { DateRangeFilter } from "@/components/ui/DateRangeFilter";
import type { DateRange } from "react-day-picker";

type Category = { _id: string; code: string; name: string; expenseNature: "DIRECT" | "INDIRECT"; isSystem: boolean };
type CashBank = { _id: string; name: string; kind: "CASH" | "BANK"; currentBalance: number };
type Ledger = { _id: string; name: string; group: string };
type Expense = {
  _id: string;
  expenseNo: string;
  expenseDate: string;
  categoryCode: string;
  categoryName: string;
  expenseNature: "DIRECT" | "INDIRECT";
  title: string;
  vendorName: string;
  department: string;
  branch: string;
  cashBankName: string;
  mode: string;
  referenceNo: string;
  amount: number;
  discountAmount: number;
  taxableAmount: number;
  gstPct: number;
  gstAmount: number;
  totalAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: "UNPAID" | "PARTIAL" | "PAID";
  attachments: { name: string; url: string; mimeType: string }[];
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "POSTED" | "REJECTED" | "CANCELLED";
};
type GroupStat = { label: string; count: number; total: number; gst: number };

export default function MargDailyExpensePage() {
  const [tab, setTab] = useState<"EXPENSES" | "CATEGORIES" | "REPORTS">("EXPENSES");
  const [rows, setRows] = useState<Expense[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [accounts, setAccounts] = useState<CashBank[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [summary, setSummary] = useState({
    todayTotal: 0,
    monthTotal: 0,
    fyTotal: 0,
    pendingApprovalCount: 0,
    unpaidCount: 0,
    unpaidAmount: 0,
    totalPosted: 0,
    gstInputTotal: 0,
  });
  const [analytics, setAnalytics] = useState<{
    byCategory: GroupStat[];
    byVendor: GroupStat[];
    byDepartment: GroupStat[];
    byBranch: GroupStat[];
    byCashBank: GroupStat[];
    monthlyTrend: GroupStat[];
  }>({ byCategory: [], byVendor: [], byDepartment: [], byBranch: [], byCashBank: [], monthlyTrend: [] });

  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    expenseDate: new Date().toISOString().slice(0, 10),
    categoryCode: "RENT",
    title: "",
    vendorLedgerId: "",
    vendorName: "",
    department: "",
    branch: "",
    cashBankId: "",
    mode: "CASH",
    referenceNo: "",
    amount: 0,
    discountAmount: 0,
    gstPct: 0,
    isGstEligible: true,
    paidAmount: 0,
    notes: "",
  });
  const [attachments, setAttachments] = useState<{ name: string; url: string; mimeType: string }[]>([]);

  const [catOpen, setCatOpen] = useState(false);
  const [catForm, setCatForm] = useState({ name: "", expenseNature: "INDIRECT" as "DIRECT" | "INDIRECT" });

  const [payOpen, setPayOpen] = useState(false);
  const [payTarget, setPayTarget] = useState<Expense | null>(null);
  const [payForm, setPayForm] = useState({ cashBankId: "", amount: 0, mode: "CASH", referenceNo: "" });

  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setCategories([]);
      setAccounts([]);
      setLedgers([]);
      return;
    }
    const qs = new URLSearchParams({ companyId: activeCompanyId });
    if (categoryFilter !== "ALL") qs.set("categoryCode", categoryFilter);
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (fromDate) qs.set("from", fromDate);
    if (toDate) qs.set("to", toDate);

    const [eRes, cRes, aRes, lRes] = await Promise.all([
      fetch(`/api/v1/marg/expenses?${qs.toString()}`),
      fetch(`/api/v1/marg/expenses/categories?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/cash-bank?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
    ]);
    const [eJ, cJ, aJ, lJ] = await Promise.all([eRes.json(), cRes.json(), aRes.json(), lRes.json()]);
    if (eRes.ok) {
      setRows(eJ.data || []);
      if (eJ.summary) setSummary(eJ.summary);
      if (eJ.analytics) setAnalytics(eJ.analytics);
    }
    if (cRes.ok) setCategories(cJ.data || []);
    if (aRes.ok) setAccounts(aJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
  }, [activeCompanyId, categoryFilter, statusFilter, fromDate, toDate]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setForm({
      expenseDate: new Date().toISOString().slice(0, 10),
      categoryCode: categories[0]?.code || "OTHER_EXPENSES",
      title: "",
      vendorLedgerId: "",
      vendorName: "",
      department: "",
      branch: "",
      cashBankId: accounts[0]?._id || "",
      mode: accounts[0]?.kind === "BANK" ? "BANK" : "CASH",
      referenceNo: "",
      amount: 0,
      discountAmount: 0,
      gstPct: 0,
      isGstEligible: true,
      paidAmount: 0,
      notes: "",
    });
    setAttachments([]);
    setOpen(true);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 1_500_000) return toast.error("Attachment must be under 1.5 MB");
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setAttachments((p) => [...p, { name: file.name, url: reader.result as string, mimeType: file.type }]);
      }
    };
    reader.readAsDataURL(file);
  };

  const taxablePreview = Math.max(0, Number(form.amount || 0) - Number(form.discountAmount || 0));
  const gstPreview = Math.round(taxablePreview * Number(form.gstPct || 0)) / 100;
  const totalPreview = Math.round((taxablePreview + gstPreview) * 100) / 100;

  const saveExpense = async (actionMode: "SAVE_DRAFT" | "SUBMIT" | "POST") => {
    if (!activeCompanyId) return toast.error("Select a Company first");
    if (!form.title.trim()) return toast.error("Enter expense description/title");
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/marg/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompanyId,
          actionMode,
          ...form,
          vendorLedgerId: form.vendorLedgerId || null,
          cashBankId: form.cashBankId || null,
          attachments,
        }),
      });
      const j = await res.json();
      if (!res.ok) return toast.error(j.error || "Failed to save expense");
      toast.success(
        actionMode === "SAVE_DRAFT"
          ? "Saved as Draft"
          : actionMode === "SUBMIT"
            ? "Submitted for Approval"
            : "Expense Posted to Ledger & Cash/Bank"
      );
      setOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (id: string, action: "SUBMIT" | "APPROVE" | "REJECT" | "POST" | "CANCEL") => {
    const res = await fetch("/api/v1/marg/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, companyId: activeCompanyId, action }),
    });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || `Failed to ${action.toLowerCase()}`);
    toast.success(`Expense ${action.toLowerCase()}ed`);
    load();
  };

  const deleteDraft = async (id: string) => {
    const res = await fetch(`/api/v1/marg/expenses?id=${id}`, { method: "DELETE" });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || "Cannot delete posted expense");
    toast.success("Draft deleted");
    load();
  };

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget || !payForm.cashBankId) return toast.error("Select Cash/Bank account");
    const res = await fetch("/api/v1/marg/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: payTarget._id, companyId: activeCompanyId, action: "PAY", ...payForm }),
    });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || "Failed to record payment");
    toast.success("Expense payment posted");
    setPayOpen(false);
    load();
  };

  const createCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return;
    const res = await fetch("/api/v1/marg/expenses/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: activeCompanyId, ...catForm }),
    });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || "Failed to create category");
    toast.success("Custom expense category created & mapped to ledger");
    setCatOpen(false);
    setCatForm({ name: "", expenseNature: "INDIRECT" });
    load();
  };

  const exportExcel = async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Expenses");
    ws.addRow(["Exp #", "Date", "Category", "Title", "Vendor", "Department", "Branch", "Taxable", "GST", "Total", "Paid", "Due", "Status"]);
    for (const r of rows) {
      ws.addRow([
        r.expenseNo,
        new Date(r.expenseDate).toLocaleDateString(),
        r.categoryName,
        r.title,
        r.vendorName,
        r.department,
        r.branch,
        r.taxableAmount,
        r.gstAmount,
        r.totalAmount,
        r.paidAmount,
        r.balanceDue,
        r.status,
      ]);
    }
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "Expense_Report.xlsx";
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const doc = new jsPDF();
    doc.setFontSize(13);
    doc.text("Marg ERP Expense Report", 14, 16);
    autoTable(doc, {
      startY: 24,
      head: [["Exp #", "Date", "Category", "Title", "Total", "Due", "Status"]],
      body: rows.map((r) => [
        r.expenseNo,
        new Date(r.expenseDate).toLocaleDateString(),
        r.categoryName,
        r.title,
        `Rs. ${r.totalAmount}`,
        `Rs. ${r.balanceDue}`,
        r.status,
      ]),
    });
    doc.save("Expense_Report.pdf");
  };

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Expense Management (Marg ERP)</h1>
          <p className="text-xs text-slate-500">
            Draft, Maker-Checker approval, Paid/Unpaid/Partial settlement, Input GST, Categories &amp; P&amp;L integration.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant={tab === "EXPENSES" ? "default" : "outline"} size="sm" onClick={() => setTab("EXPENSES")}>
            Expenses
          </Button>
          <Button variant={tab === "CATEGORIES" ? "default" : "outline"} size="sm" onClick={() => setTab("CATEGORIES")}>
            Categories ({categories.length})
          </Button>
          <Button variant={tab === "REPORTS" ? "default" : "outline"} size="sm" onClick={() => setTab("REPORTS")}>
            Dashboard &amp; Reports
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Add Expense
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">This Month</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">₹{summary.monthTotal.toLocaleString()}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">This Financial Year</div>
          <div className="text-lg font-bold text-slate-900 mt-0.5">₹{summary.fyTotal.toLocaleString()}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Pending Approvals</div>
          <div className="text-lg font-bold text-amber-600 mt-0.5">{summary.pendingApprovalCount}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Unpaid ({summary.unpaidCount})</div>
          <div className="text-lg font-bold text-red-600 mt-0.5">₹{summary.unpaidAmount.toLocaleString()}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-slate-500">Input GST (ITC)</div>
          <div className="text-lg font-bold text-emerald-700 mt-0.5">₹{summary.gstInputTotal.toLocaleString()}</div>
        </div>
      </div>

      {tab === "EXPENSES" && (
        <>
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-2.5 items-center text-xs">
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="h-9 border rounded px-2 bg-white">
              <option value="ALL">All Categories</option>
              {categories.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="h-9 border rounded px-2 bg-white">
              <option value="ALL">All Statuses</option>
              <option value="DRAFT">Draft</option>
              <option value="PENDING_APPROVAL">Pending Approval</option>
              <option value="APPROVED">Approved</option>
              <option value="POSTED">Posted</option>
              <option value="REJECTED">Rejected</option>
              <option value="CANCELLED">Cancelled</option>
            </select>
            <DateRangeFilter
              value={dateRange}
              onChange={(range) => {
                setDateRange(range);
                const fmt = (d?: Date) =>
                  d
                    ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
                    : "";
                setFromDate(fmt(range?.from));
                setToDate(fmt(range?.to || range?.from));
              }}
            />
            <Button variant="outline" size="sm" onClick={exportExcel}><FileSpreadsheet className="h-3.5 w-3.5 mr-1" /> Excel</Button>
            <Button variant="outline" size="sm" onClick={exportPdf}><Download className="h-3.5 w-3.5 mr-1" /> PDF</Button>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b text-left text-slate-600">
                <tr>
                  <th className="py-2.5 px-3">Exp #</th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3">Particulars / Vendor</th>
                  <th className="py-2.5 px-3">Total</th>
                  <th className="py-2.5 px-3">Balance Due</th>
                  <th className="py-2.5 px-3">Doc Status</th>
                  <th className="py-2.5 px-3">Pay Status</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.length === 0 ? (
                  <tr><td colSpan={9} className="py-8 text-center text-slate-400">No expenses found.</td></tr>
                ) : (
                  rows.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono">{r.expenseNo}</td>
                      <td className="py-2.5 px-3">{new Date(r.expenseDate).toLocaleDateString()}</td>
                      <td className="py-2.5 px-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.categoryName}</span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-slate-900 flex items-center gap-1">
                          <ReceiptText className="h-3.5 w-3.5 text-slate-400" /> {r.title}
                          {r.attachments?.length > 0 && <Paperclip className="h-3 w-3 text-blue-600" />}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {[r.vendorName, r.department, r.branch].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-bold">₹{r.totalAmount.toLocaleString()}</td>
                      <td className="py-2.5 px-3 font-semibold text-red-600">₹{(r.balanceDue || 0).toLocaleString()}</td>
                      <td className="py-2.5 px-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${r.status === "POSTED" ? "bg-emerald-50 text-emerald-700" : r.status === "CANCELLED" || r.status === "REJECTED" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.paymentStatus}</span></td>
                      <td className="py-2.5 px-3 text-right">
                        <div className="inline-flex gap-1">
                          {r.status === "DRAFT" && (
                            <Button variant="outline" size="sm" className="h-7 px-2" title="Submit for Approval" onClick={() => runAction(r._id, "SUBMIT")}>
                              <Send className="h-3.5 w-3.5 text-blue-600" />
                            </Button>
                          )}
                          {(r.status === "PENDING_APPROVAL" || r.status === "DRAFT") && (
                            <Button variant="outline" size="sm" className="h-7 px-2" title="Approve" onClick={() => runAction(r._id, "APPROVE")}>
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            </Button>
                          )}
                          {r.status === "PENDING_APPROVAL" && (
                            <Button variant="outline" size="sm" className="h-7 px-2" title="Reject" onClick={() => runAction(r._id, "REJECT")}>
                              <XCircle className="h-3.5 w-3.5 text-red-600" />
                            </Button>
                          )}
                          {(r.status === "DRAFT" || r.status === "APPROVED") && (
                            <Button variant="outline" size="sm" className="h-7 px-2" title="Post to Ledger" onClick={() => runAction(r._id, "POST")}>
                              <FileCheck2 className="h-3.5 w-3.5 text-indigo-600" />
                            </Button>
                          )}
                          {r.status === "POSTED" && (r.balanceDue || 0) > 0 && (
                            <Button variant="outline" size="sm" className="h-7 px-2 text-emerald-700" title="Record Payment" onClick={() => { setPayTarget(r); setPayForm({ cashBankId: accounts[0]?._id || "", amount: r.balanceDue, mode: "CASH", referenceNo: "" }); setPayOpen(true); }}>
                              <Wallet className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {r.status === "POSTED" ? (
                            <Button variant="outline" size="sm" className="h-7 px-2 text-red-600" title="Cancel & Reverse" onClick={() => runAction(r._id, "CANCEL")}>
                              <Ban className="h-3.5 w-3.5" />
                            </Button>
                          ) : (r.status === "DRAFT" || r.status === "REJECTED") ? (
                            <Button variant="outline" size="sm" className="h-7 px-2 text-red-600" title="Delete Draft" onClick={() => deleteDraft(r._id)}>
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === "CATEGORIES" && (
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="flex justify-between items-center">
            <div className="text-sm font-semibold text-slate-900">Configurable Expense Categories (Mapped to Ledger Accounts)</div>
            <Button size="sm" onClick={() => setCatOpen(true)}><Plus className="h-3.5 w-3.5 mr-1" /> Add Custom Category</Button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
            {categories.map((c) => (
              <div key={c._id} className="border rounded-lg p-3 flex justify-between items-center">
                <div>
                  <div className="font-semibold text-slate-900">{c.name}</div>
                  <div className="text-[10px] text-slate-500">{c.code} · {c.expenseNature} EXPENSE</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{c.isSystem ? "Default" : "Custom"}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "REPORTS" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          {[
            { title: "Top Expense Categories", items: analytics.byCategory },
            { title: "Monthly Expense Trend", items: analytics.monthlyTrend },
            { title: "Vendor-Wise Expenses", items: analytics.byVendor },
            { title: "Department-Wise Expenses", items: analytics.byDepartment },
            { title: "Branch-Wise Expenses", items: analytics.byBranch },
            { title: "Cash & Bank Expense Breakdown", items: analytics.byCashBank },
          ].map((sec) => (
            <div key={sec.title} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
              <div className="font-semibold text-sm text-slate-900">{sec.title}</div>
              {sec.items.length === 0 ? (
                <div className="py-4 text-slate-400">No posted expense data.</div>
              ) : (
                <div className="divide-y">
                  {sec.items.map((x) => (
                    <div key={x.label} className="py-1.5 flex justify-between">
                      <span>{x.label} ({x.count})</span>
                      <span className="font-semibold">₹{x.total.toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Expense Dialog */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>New Expense Entry</DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="col-span-2 sm:col-span-1">
              <Label className="text-xs">Title / Description *</Label>
              <Input required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Category *</Label>
              <select value={form.categoryCode} onChange={(e) => setForm({ ...form, categoryCode: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                {categories.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Date</Label>
              <Input type="date" value={form.expenseDate} onChange={(e) => setForm({ ...form, expenseDate: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Vendor Ledger (for Unpaid/Partial)</Label>
              <select value={form.vendorLedgerId} onChange={(e) => { const l = ledgers.find((x) => x._id === e.target.value); setForm({ ...form, vendorLedgerId: e.target.value, vendorName: l?.name || form.vendorName }); }} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Walk-in / None</option>
                {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
              </select>
            </div>
            <div><Label className="text-xs">Department</Label><Input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></div>
            <div><Label className="text-xs">Branch</Label><Input value={form.branch} onChange={(e) => setForm({ ...form, branch: e.target.value })} /></div>
            <div><Label className="text-xs">Amount (₹) *</Label><Input type="number" min={1} step="0.01" value={form.amount || ""} onChange={(e) => { const amt = Number(e.target.value); setForm({ ...form, amount: amt, paidAmount: amt }); }} /></div>
            <div><Label className="text-xs">Discount (₹)</Label><Input type="number" min={0} value={form.discountAmount} onChange={(e) => setForm({ ...form, discountAmount: Number(e.target.value || 0) })} /></div>
            <div><Label className="text-xs">GST %</Label><Input type="number" min={0} max={28} value={form.gstPct} onChange={(e) => setForm({ ...form, gstPct: Number(e.target.value || 0) })} /></div>
            <div>
              <Label className="text-xs">Paid From (Cash/Bank)</Label>
              <select value={form.cashBankId} onChange={(e) => setForm({ ...form, cashBankId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Unpaid (Payable)</option>
                {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Paid Amount (₹)</Label>
              <Input type="number" min={0} step="0.01" value={form.paidAmount} onChange={(e) => setForm({ ...form, paidAmount: Number(e.target.value || 0) })} />
            </div>
            <div>
              <Label className="text-xs">Mode</Label>
              <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="CASH">Cash</option><option value="BANK">Bank</option><option value="UPI">UPI</option><option value="CHEQUE">Cheque</option><option value="NEFT">NEFT</option><option value="RTGS">RTGS</option>
              </select>
            </div>
            <div><Label className="text-xs">Reference #</Label><Input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} /></div>
            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={form.isGstEligible} onChange={(e) => setForm({ ...form, isGstEligible: e.target.checked })} />
                <span>Eligible Input GST</span>
              </label>
            </div>
            <div>
              <Label className="text-xs">Upload Bill / Receipt</Label>
              <Input type="file" accept="image/*,.pdf" onChange={handleFileUpload} className="h-9" />
            </div>
            <div className="col-span-2 sm:col-span-3 bg-slate-50 border rounded p-2.5 flex justify-between items-center">
              <span>Taxable: ₹{taxablePreview} · GST: ₹{gstPreview} · Attachments: {attachments.length}</span>
              <span className="font-bold text-sm">Total: ₹{totalPreview}</span>
            </div>
          </div>
          <DialogFooter className="gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setOpen(false)}>Close</Button>
            <Button variant="outline" size="sm" disabled={submitting} onClick={() => saveExpense("SAVE_DRAFT")}>Save Draft</Button>
            <Button variant="outline" size="sm" disabled={submitting} onClick={() => saveExpense("SUBMIT")}>Submit Approval</Button>
            <Button size="sm" disabled={submitting} onClick={() => saveExpense("POST")}>Post Expense</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Custom Category Dialog */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Add Custom Expense Category</DialogTitle></DialogHeader>
          <form onSubmit={createCategory} className="space-y-3 text-xs">
            <div><Label className="text-xs">Category Name *</Label><Input required value={catForm.name} onChange={(e) => setCatForm({ ...catForm, name: e.target.value })} /></div>
            <div>
              <Label className="text-xs">P&amp;L Nature</Label>
              <select value={catForm.expenseNature} onChange={(e) => setCatForm({ ...catForm, expenseNature: e.target.value as "DIRECT" | "INDIRECT" })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="INDIRECT">Indirect Expense</option>
                <option value="DIRECT">Direct Expense</option>
              </select>
            </div>
            <DialogFooter><Button type="submit" size="sm">Create Category</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Partial/Full Settlement Dialog */}
      <Dialog open={payOpen} onOpenChange={setPayOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Pay Expense ({payTarget?.expenseNo})</DialogTitle></DialogHeader>
          <form onSubmit={submitPayment} className="space-y-3 text-xs">
            <div>
              <Label className="text-xs">Cash / Bank *</Label>
              <select required value={payForm.cashBankId} onChange={(e) => setPayForm({ ...payForm, cashBankId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
              </select>
            </div>
            <div><Label className="text-xs">Amount (₹) *</Label><Input required type="number" min={1} max={payTarget?.balanceDue || 9999999} step="0.01" value={payForm.amount} onChange={(e) => setPayForm({ ...payForm, amount: Number(e.target.value) })} /></div>
            <div><Label className="text-xs">Reference #</Label><Input value={payForm.referenceNo} onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })} /></div>
            <DialogFooter><Button type="submit" size="sm">Record Payment</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
