"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download, FileSpreadsheet } from "lucide-react";
import ExcelJS from "exceljs";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const REPORTS = [
  { id: "DAY_BOOK", label: "Day Book (Posted Journals)" },
  { id: "TRIAL_BALANCE", label: "Trial Balance" },
  { id: "PROFIT_AND_LOSS", label: "Profit & Loss" },
  { id: "BALANCE_SHEET", label: "Balance Sheet" },
  { id: "CASH_FLOW", label: "Cash Flow Summary" },
  { id: "CASH_BOOK", label: "Cash Book" },
  { id: "BANK_BOOK", label: "Bank Book" },
  { id: "OUTSTANDING_RECEIVABLE", label: "Outstanding Receivable" },
  { id: "OUTSTANDING_PAYABLE", label: "Outstanding Payable" },
  { id: "SALES_REGISTER", label: "Sales Register" },
  { id: "PURCHASE_REGISTER", label: "Purchase Register" },
  { id: "STOCK_SUMMARY", label: "Stock Summary" },
  { id: "LOW_STOCK", label: "Low Stock Report" },
];

type Obj = Record<string, unknown>;

export default function CompanyReportsPage() {
  const params = useParams<{ companyId: string }>();
  const companyId = params?.companyId || "";
  const [report, setReport] = useState("DAY_BOOK");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [data, setData] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!companyId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams({ companyId, report });
      if (from) qs.set("from", from);
      if (to) qs.set("to", to);
      const res = await fetch(`/api/v1/marg/reports?${qs.toString()}`);
      const json = await res.json();
      if (res.ok) setData(json.data);
    } finally {
      setLoading(false);
    }
  }, [companyId, report, from, to]);

  useEffect(() => {
    load();
  }, [load]);

  const flatRows = (): Obj[] => {
    if (Array.isArray(data)) return data as Obj[];
    if (data && typeof data === "object") {
      const obj = data as Obj;
      if (Array.isArray(obj.rows)) return obj.rows as Obj[];
      return [obj];
    }
    return [];
  };

  const exportExcel = async () => {
    const rows = flatRows();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(report);
    if (rows.length > 0) {
      const cols = Object.keys(rows[0]).filter((k) => k !== "lines" && k !== "items");
      ws.addRow(cols);
      for (const r of rows) ws.addRow(cols.map((c) => String(r[c] ?? "")));
    }
    const buf = await wb.xlsx.writeBuffer();
    const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${report}.xlsx`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportPdf = () => {
    const rows = flatRows();
    const doc = new jsPDF();
    doc.setFontSize(13);
    doc.text(`Marg ERP Report: ${report}`, 14, 16);
    if (rows.length > 0) {
      const cols = Object.keys(rows[0]).filter((k) => k !== "lines" && k !== "items").slice(0, 6);
      autoTable(doc, {
        startY: 24,
        head: [cols],
        body: rows.map((r) => cols.map((c) => String(r[c] ?? ""))),
      });
    }
    doc.save(`${report}.pdf`);
  };

  const renderContent = () => {
    if (loading) return <div className="py-10 text-center text-slate-400">Generating report...</div>;
    if (!data) return <div className="py-10 text-center text-slate-400">No data available.</div>;

    if (report === "TRIAL_BALANCE") {
      const tb = data as { rows: Obj[]; totalDebit: number; totalCredit: number };
      return (
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2 px-3">Code</th>
              <th className="py-2 px-3">Account</th>
              <th className="py-2 px-3">Group</th>
              <th className="py-2 px-3 text-right">Closing Dr</th>
              <th className="py-2 px-3 text-right">Closing Cr</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {(tb.rows || []).map((r, i) => (
              <tr key={i} className="hover:bg-slate-50">
                <td className="py-2 px-3 font-mono">{String(r.code)}</td>
                <td className="py-2 px-3 font-medium">{String(r.name)}</td>
                <td className="py-2 px-3 text-slate-500">{String(r.groupName)}</td>
                <td className="py-2 px-3 text-right">₹{Number(r.closingDebit || 0).toLocaleString()}</td>
                <td className="py-2 px-3 text-right">₹{Number(r.closingCredit || 0).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-50 border-t font-bold">
            <tr>
              <td colSpan={3} className="py-2 px-3 text-right">Totals</td>
              <td className="py-2 px-3 text-right">₹{Number(tb.totalDebit || 0).toLocaleString()}</td>
              <td className="py-2 px-3 text-right">₹{Number(tb.totalCredit || 0).toLocaleString()}</td>
            </tr>
          </tfoot>
        </table>
      );
    }

    if (report === "PROFIT_AND_LOSS") {
      const pl = data as { totalIncome: number; totalExpense: number; netProfit: number };
      return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4">
          <div className="border rounded-lg p-4"><div className="text-slate-500">Total Income</div><div className="text-lg font-bold text-emerald-700">₹{Number(pl.totalIncome || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Total Expense</div><div className="text-lg font-bold text-red-600">₹{Number(pl.totalExpense || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Net Profit / Loss</div><div className={`text-lg font-bold ${pl.netProfit >= 0 ? "text-emerald-700" : "text-red-600"}`}>₹{Number(pl.netProfit || 0).toLocaleString()}</div></div>
        </div>
      );
    }

    if (report === "BALANCE_SHEET") {
      const bs = data as { totalAssets: number; totalLiabilities: number; netProfit: number; totalLiabilitiesAndEquity: number };
      return (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4">
          <div className="border rounded-lg p-4"><div className="text-slate-500">Total Assets</div><div className="text-lg font-bold text-slate-900">₹{Number(bs.totalAssets || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Total Liabilities</div><div className="text-lg font-bold text-slate-900">₹{Number(bs.totalLiabilities || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Liabilities + Equity</div><div className="text-lg font-bold text-emerald-700">₹{Number(bs.totalLiabilitiesAndEquity || 0).toLocaleString()}</div></div>
        </div>
      );
    }

    if (report === "CASH_FLOW") {
      const cf = data as { inflows: number; outflows: number; netCashFlow: number; contraTransfers: number };
      return (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 p-4">
          <div className="border rounded-lg p-4"><div className="text-slate-500">Inflows (Receipts)</div><div className="text-lg font-bold text-emerald-700">₹{Number(cf.inflows || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Outflows (Payments)</div><div className="text-lg font-bold text-red-600">₹{Number(cf.outflows || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Net Cash Flow</div><div className="text-lg font-bold text-slate-900">₹{Number(cf.netCashFlow || 0).toLocaleString()}</div></div>
          <div className="border rounded-lg p-4"><div className="text-slate-500">Contra Volume</div><div className="text-lg font-bold text-blue-600">₹{Number(cf.contraTransfers || 0).toLocaleString()}</div></div>
        </div>
      );
    }

    const rows = flatRows();
    if (rows.length === 0) return <div className="py-10 text-center text-slate-400">No records found for this report.</div>;
    const cols = Object.keys(rows[0]).filter((k) => !["_id", "tenantId", "companyId", "financialYearId", "__v", "lines", "items"].includes(k)).slice(0, 8);
    return (
      <table className="w-full text-xs">
        <thead className="bg-slate-50 border-b text-left text-slate-600">
          <tr>{cols.map((c) => <th key={c} className="py-2 px-3 capitalize">{c}</th>)}</tr>
        </thead>
        <tbody className="divide-y">
          {rows.map((r, idx) => (
            <tr key={idx} className="hover:bg-slate-50">
              {cols.map((c) => (
                <td key={c} className="py-2 px-3 text-slate-700">{String(r[c] ?? "—")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Financial, Inventory & GST Reports</h1>
          <p className="text-xs text-slate-500">Generated strictly from posted journals and permanent stock movements.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={exportExcel}><FileSpreadsheet className="h-4 w-4 mr-1.5" /> Excel</Button>
          <Button variant="outline" size="sm" onClick={exportPdf}><Download className="h-4 w-4 mr-1.5" /> PDF</Button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap gap-3 items-center text-xs">
        <select value={report} onChange={(e) => setReport(e.target.value)} className="h-9 border rounded px-2.5 bg-white font-medium min-w-56">
          {REPORTS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
        </select>
        <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40 h-9" />
        <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40 h-9" />
        <Button size="sm" onClick={load}>Refresh</Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">{renderContent()}</div>
    </div>
  );
}
