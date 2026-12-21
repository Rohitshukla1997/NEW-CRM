"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Building2,
  Landmark,
  Package,
  Receipt,
  ReceiptText,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";

type DashboardData = {
  company: {
    _id: string;
    companyCode: string;
    name: string;
    gstin: string;
    financialYear: string;
    state: string;
    address: string;
    phone: string;
    email: string;
  };
  stats: {
    totalSales: number;
    totalReceivable: number;
    totalPurchase: number;
    totalPayable: number;
    cashBalance?: number;
    bankBalance?: number;
    cashBankBalance: number;
    itemCount: number;
    stockValue: number;
    ledgerCount: number;
    proformaCount: number;
    salesCount: number;
    purchaseCount: number;
    totalExpenses?: number;
    monthExpenses?: number;
    unpaidExpenses?: number;
    expenseCount?: number;
    gstLiability?: number;
    gstInputCredit?: number;
    netProfit?: number;
  };
  recentBills: { _id: string; billNo: string; billType: string; ledgerName: string; grandTotal: number; balanceDue: number; paymentStatus: string }[];
  recentVouchers: { _id: string; voucherNo: string; voucherType: string; ledgerName: string; cashBankName: string; amount: number }[];
  recentExpenses?: { _id: string; expenseNo: string; categoryName: string; title: string; totalAmount: number; balanceDue: number; paymentStatus: string; cashBankName: string }[];
};

export default function CompanyWorkspaceDashboardPage() {
  const params = useParams<{ companyId: string }>();
  const companyId = params?.companyId || "";
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = React.useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    setError(null);
    try {
      const r = await fetch(`/api/v1/marg/companies/${encodeURIComponent(companyId)}/dashboard`);
      const j = await r.json().catch(() => null);
      if (!r.ok) {
        setError(j?.error || `Failed to load dashboard (${r.status})`);
        setData(null);
        return;
      }
      if (j) setData(j);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Network error loading dashboard");
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <div className="p-8 text-xs text-slate-500">Loading company dashboard...</div>;
  }

  if (error || !data) {
    return (
      <div className="p-8 bg-white border border-red-200 rounded-xl text-xs space-y-2">
        <div className="font-semibold text-red-600">{error || "Company dashboard unavailable."}</div>
        <button
          type="button"
          onClick={load}
          className="px-3 py-1.5 rounded bg-slate-900 text-white text-xs cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const { company, stats, recentBills, recentVouchers, recentExpenses = [] } = data;
  const base = `/company-workspace/${companyId}`;

  return (
    <div className="space-y-5">
      {/* Company Profile Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="h-12 w-12 rounded-xl bg-[#1e2330] text-white flex items-center justify-center shrink-0">
            <Building2 className="h-6 w-6 text-emerald-400" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-slate-900">{company.name}</h1>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">{company.companyCode}</span>
            </div>
            <div className="text-xs text-slate-500 mt-1 flex flex-wrap gap-x-4 gap-y-1">
              <span>FY: <strong>{company.financialYear}</strong></span>
              {company.gstin && <span>GSTIN: <strong className="font-mono">{company.gstin}</strong></span>}
              {company.state && <span>State: <strong>{company.state}</strong></span>}
              {company.phone && <span>Phone: {company.phone}</span>}
              {company.email && <span>Email: {company.email}</span>}
            </div>
            {company.address && <div className="text-xs text-slate-500 mt-0.5">{company.address}</div>}
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <Link href={`${base}/sales-bill`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><Receipt className="h-3.5 w-3.5 text-blue-600" /> Total Sales ({stats.salesCount})</div>
          <div className="text-lg font-bold text-slate-900 mt-1">₹{stats.totalSales.toLocaleString()}</div>
          <div className="text-[11px] text-red-600 mt-0.5">Due: ₹{stats.totalReceivable.toLocaleString()}</div>
        </Link>

        <Link href={`${base}/purchase-bill`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><ShoppingBag className="h-3.5 w-3.5 text-purple-600" /> Purchases ({stats.purchaseCount})</div>
          <div className="text-lg font-bold text-slate-900 mt-1">₹{stats.totalPurchase.toLocaleString()}</div>
          <div className="text-[11px] text-amber-600 mt-0.5">Payable: ₹{stats.totalPayable.toLocaleString()}</div>
        </Link>

        <Link href={`${base}/cash-bank`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><Landmark className="h-3.5 w-3.5 text-emerald-600" /> Cash & Bank</div>
          <div className="text-lg font-bold text-emerald-700 mt-1">₹{stats.cashBankBalance.toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Cash: ₹{(stats.cashBalance ?? 0).toLocaleString()} · Bank: ₹{(stats.bankBalance ?? 0).toLocaleString()}
          </div>
        </Link>

        <Link href={`${base}/item-master`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><Package className="h-3.5 w-3.5 text-indigo-600" /> Inventory Items</div>
          <div className="text-lg font-bold text-slate-900 mt-1">{stats.itemCount}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Value: ₹{stats.stockValue.toLocaleString()}</div>
        </Link>

        <Link href={`${base}/ledger-creation`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><Users className="h-3.5 w-3.5 text-slate-600" /> Party Ledgers</div>
          <div className="text-lg font-bold text-slate-900 mt-1">{stats.ledgerCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Customers & Suppliers</div>
        </Link>

        <Link href={`${base}/daily-expense`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><ReceiptText className="h-3.5 w-3.5 text-rose-600" /> Expenses ({stats.expenseCount ?? 0})</div>
          <div className="text-lg font-bold text-rose-700 mt-1">₹{(stats.totalExpenses ?? 0).toLocaleString()}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Month: ₹{(stats.monthExpenses ?? 0).toLocaleString()} · Due: ₹{(stats.unpaidExpenses ?? 0).toLocaleString()}
          </div>
        </Link>

        <Link href={`${base}/reports`} className="bg-white border border-slate-200 rounded-xl p-4 hover:border-slate-300 transition">
          <div className="text-slate-500 flex items-center gap-1"><Wallet className="h-3.5 w-3.5 text-amber-600" /> Net Profit & GST</div>
          <div className={`text-lg font-bold mt-1 ${(stats.netProfit ?? 0) >= 0 ? "text-emerald-700" : "text-red-600"}`}>
            ₹{(stats.netProfit ?? 0).toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            GST Due: ₹{(stats.gstLiability ?? 0).toLocaleString()} · ITC: ₹{(stats.gstInputCredit ?? 0).toLocaleString()}
          </div>
        </Link>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="text-sm font-semibold text-slate-900">Recent Bills</div>
          {recentBills.length === 0 ? (
            <div className="py-6 text-center text-slate-400">No bills created for this company yet.</div>
          ) : (
            <div className="divide-y">
              {recentBills.map((b) => (
                <div key={b._id} className="py-2 flex justify-between items-center">
                  <div>
                    <span className="font-mono font-semibold">{b.billNo}</span> ·{" "}
                    <span className="text-slate-500">{b.billType}</span> — {b.ledgerName}
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">₹{b.grandTotal.toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400">{b.paymentStatus}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="text-sm font-semibold text-slate-900">Recent Receipts & Payments</div>
          {recentVouchers.length === 0 ? (
            <div className="py-6 text-center text-slate-400">No receipts or payments recorded yet.</div>
          ) : (
            <div className="divide-y">
              {recentVouchers.map((v) => (
                <div key={v._id} className="py-2 flex justify-between items-center">
                  <div>
                    <span className="font-mono font-semibold">{v.voucherNo}</span> ·{" "}
                    <span className="text-slate-500">{v.voucherType}</span> — {v.ledgerName}
                  </div>
                  <div className={`font-bold ${v.voucherType === "RECEIPT" ? "text-emerald-700" : "text-red-600"}`}>
                    ₹{v.amount.toLocaleString()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
          <div className="flex justify-between items-center">
            <div className="text-sm font-semibold text-slate-900">Recent Daily Expenses</div>
            <Link href={`${base}/daily-expense`} className="text-[11px] text-blue-600 hover:underline">View All</Link>
          </div>
          {recentExpenses.length === 0 ? (
            <div className="py-6 text-center text-slate-400">No expenses posted for this company yet.</div>
          ) : (
            <div className="divide-y">
              {recentExpenses.map((ex) => (
                <div key={ex._id} className="py-2 flex justify-between items-center">
                  <div>
                    <span className="font-mono font-semibold">{ex.expenseNo}</span> ·{" "}
                    <span className="text-slate-500">{ex.categoryName}</span> — {ex.title}
                    <div className="text-[10px] text-slate-400">{ex.cashBankName || "Vendor Payable"}</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold text-rose-700">₹{ex.totalAmount.toLocaleString()}</div>
                    <div className="text-[10px] text-slate-400">{ex.paymentStatus}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
