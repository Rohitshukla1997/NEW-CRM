"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string; group: string; mobile: string; gstin: string; openingBalance: number; openingType: string };
type StatementEntry = { date: string; refNo: string; particulars: string; type: string; debit: number; credit: number; billTotal?: number; paidAmount?: number; balanceDue?: number };
type Statement = {
  ledger: Ledger | null;
  entries: StatementEntry[];
  totalDebit: number;
  totalCredit: number;
  netBalance: number;
};

export default function MargLedgerListingPage() {
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [statement, setStatement] = useState<Statement | null>(null);
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const loadLedgers = useCallback(async () => {
    if (!activeCompanyId) {
      setLedgers([]);
      setSelectedId("");
      setStatement(null);
      return;
    }
    const res = await fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`);
    const json = await res.json();
    if (res.ok) {
      const list: Ledger[] = json.data || [];
      setLedgers(list);
      setSelectedId(list[0]?._id || "");
      if (list.length === 0) setStatement(null);
    }
  }, [activeCompanyId]);

  useEffect(() => {
    loadLedgers();
  }, [loadLedgers]);

  useEffect(() => {
    if (!selectedId || !activeCompanyId) return;
    fetch(`/api/v1/marg/ledgers?ledgerId=${selectedId}&companyId=${activeCompanyId}`)
      .then((r) => r.json())
      .then((j) => setStatement(j.statement || null));
  }, [selectedId, activeCompanyId]);

  let running = 0;

  return (
    <div className="space-y-5">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">9. Ledger Account Listing & Statement</h1>
          <p className="text-xs text-slate-500">
            Select any Customer / Party Ledger to inspect their bill list, Debit, Credit, and Running Balance.
          </p>
        </div>
        <select
          value={selectedId}
          onChange={(e) => setSelectedId(e.target.value)}
          className="h-9 text-xs border border-slate-200 rounded-md px-3 bg-white min-w-[240px]"
        >
          <option value="">Select Party Ledger...</option>
          {ledgers.map((l) => (
            <option key={l._id} value={l._id}>{l.name} ({l.group === "SUNDRY_DEBTOR" ? "Customer" : "Supplier"})</option>
          ))}
        </select>
      </div>

      {statement && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500">Total Debit (Dr)</div>
              <div className="text-xl font-bold text-slate-900 mt-1">₹{statement.totalDebit.toLocaleString()}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500">Total Credit (Cr)</div>
              <div className="text-xl font-bold text-emerald-700 mt-1">₹{statement.totalCredit.toLocaleString()}</div>
            </div>
            <div className="bg-white border border-slate-200 rounded-lg p-4">
              <div className="text-slate-500">Net Closing Balance</div>
              <div className={`text-xl font-bold mt-1 ${statement.netBalance >= 0 ? "text-blue-700" : "text-red-600"}`}>
                ₹{Math.abs(statement.netBalance).toLocaleString()} {statement.netBalance >= 0 ? "Dr" : "Cr"}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
            <div className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-1.5">
              <BookOpen className="h-4 w-4" /> Ledger Statement: {statement.ledger?.name}
            </div>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left text-slate-500">
                  <th className="py-2 pr-2">Date</th>
                  <th className="py-2 pr-2">Ref #</th>
                  <th className="py-2 pr-2">Particulars</th>
                  <th className="py-2 pr-2">Debit (Dr)</th>
                  <th className="py-2 pr-2">Credit (Cr)</th>
                  <th className="py-2">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {statement.entries.length === 0 ? (
                  <tr><td colSpan={6} className="py-6 text-center text-slate-400">No bills or vouchers for this ledger yet.</td></tr>
                ) : (
                  statement.entries.map((e, i) => {
                    running += e.debit - e.credit;
                    return (
                      <tr key={i}>
                        <td className="py-2 pr-2">{new Date(e.date).toLocaleDateString()}</td>
                        <td className="py-2 pr-2 font-mono">{e.refNo}</td>
                        <td className="py-2 pr-2">{e.particulars}</td>
                        <td className="py-2 pr-2 font-medium">{e.debit > 0 ? `₹${e.debit.toLocaleString()}` : "—"}</td>
                        <td className="py-2 pr-2 font-medium text-emerald-700">{e.credit > 0 ? `₹${e.credit.toLocaleString()}` : "—"}</td>
                        <td className="py-2 font-semibold">₹{Math.abs(running).toLocaleString()} {running >= 0 ? "Dr" : "Cr"}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
