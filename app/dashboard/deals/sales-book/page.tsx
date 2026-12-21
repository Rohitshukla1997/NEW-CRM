"use client";

import React, { useEffect, useState } from "react";
import { BookText } from "lucide-react";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type LinkedVoucher = { _id: string; voucherNo: string; voucherDate: string; amount: number; mode: string; cashBankName: string };
type SalesBookRow = {
  _id: string;
  billNo: string;
  billDate: string;
  ledgerName: string;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: string;
  linkedVouchers: LinkedVoucher[];
};

export default function MargSalesBookPage() {
  const [rows, setRows] = useState<SalesBookRow[]>([]);
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  useEffect(() => {
    if (!activeCompanyId) {
      setRows([]);
      return;
    }
    fetch(`/api/v1/marg/bills?billType=SALES&companyId=${activeCompanyId}`)
      .then((r) => r.json())
      .then((j) => setRows(j.data || []));
  }, [activeCompanyId]);

  const totalSales = rows.reduce((s, r) => s + r.grandTotal, 0);
  const totalCredited = rows.reduce((s, r) => s + r.paidAmount, 0);
  const totalPending = rows.reduce((s, r) => s + r.balanceDue, 0);

  return (
    <div className="space-y-5">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div>
        <h1 className="text-xl font-semibold text-slate-900">10. Sales Book (Linked with Receipts)</h1>
        <p className="text-xs text-slate-500">
          Complete Sales Bill register showing how much credit/amount has been received per bill from the Receipt module.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="bg-white border rounded-lg p-4">
          <div className="text-slate-500">Total Sales Value</div>
          <div className="text-xl font-bold text-slate-900 mt-1">₹{totalSales.toLocaleString()}</div>
        </div>
        <div className="bg-white border rounded-lg p-4">
          <div className="text-slate-500">Total Credited (Receipts)</div>
          <div className="text-xl font-bold text-emerald-700 mt-1">₹{totalCredited.toLocaleString()}</div>
        </div>
        <div className="bg-white border rounded-lg p-4">
          <div className="text-slate-500">Total Receivable Balance</div>
          <div className="text-xl font-bold text-red-600 mt-1">₹{totalPending.toLocaleString()}</div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <div className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-1.5">
          <BookText className="h-4 w-4" /> Sales Bills & Linked Receipts ({rows.length})
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Bill #</th>
              <th className="py-2 pr-2">Date</th>
              <th className="py-2 pr-2">Customer</th>
              <th className="py-2 pr-2">Bill Total</th>
              <th className="py-2 pr-2">Credited (Receipts)</th>
              <th className="py-2 pr-2">Pending</th>
              <th className="py-2 pr-2">Status</th>
              <th className="py-2">Receipt Vouchers</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="py-6 text-center text-slate-400">No sales bills recorded yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.billNo}</td>
                <td className="py-2 pr-2">{new Date(r.billDate).toLocaleDateString()}</td>
                <td className="py-2 pr-2 font-medium text-slate-900">{r.ledgerName}</td>
                <td className="py-2 pr-2 font-semibold">₹{r.grandTotal.toLocaleString()}</td>
                <td className="py-2 pr-2 font-bold text-emerald-700">₹{r.paidAmount.toLocaleString()}</td>
                <td className="py-2 pr-2 font-semibold text-red-600">₹{r.balanceDue.toLocaleString()}</td>
                <td className="py-2 pr-2"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.paymentStatus}</span></td>
                <td className="py-2 text-slate-600">
                  {r.linkedVouchers.length === 0
                    ? "—"
                    : r.linkedVouchers.map((v) => `${v.voucherNo} (₹${v.amount} ${v.mode})`).join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
