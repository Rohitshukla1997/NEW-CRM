"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { BookOpen, CalendarRange, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";
import { SearchableSelect, type SearchableOption } from "@/components/company/searchable-select";

type Ledger = {
  _id: string;
  name: string;
  group: string;
  mobile: string;
  gstin: string;
  city?: string;
  openingBalance: number;
  openingType: string;
};
type StatementEntry = {
  date: string;
  refNo: string;
  particulars: string;
  type: string;
  debit: number;
  credit: number;
  billTotal?: number;
  paidAmount?: number;
  balanceDue?: number;
};
type Statement = {
  ledger: Ledger | null;
  from: string | null;
  to: string | null;
  openingBalance: number;
  entries: StatementEntry[];
  totalDebit: number;
  totalCredit: number;
  closingBalance: number;
};
type FinancialYear = { _id: string; label: string; startDate: string; endDate: string; isActive: boolean };
type PeriodMode = "FY" | "MONTH" | "RANGE" | "ALL";

const PERIOD_MODES: { value: PeriodMode; label: string }[] = [
  { value: "FY", label: "Financial Year" },
  { value: "MONTH", label: "Month" },
  { value: "RANGE", label: "Date Range" },
  { value: "ALL", label: "All Time" },
];

const inr = (n: number) => `₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const drCr = (n: number) => (n === 0 ? inr(0) : `${inr(n)} ${n > 0 ? "Dr" : "Cr"}`);
const fmtDate = (v: string) => new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" });
const isoDay = (v: string) => new Date(v).toISOString().slice(0, 10);
const thisMonth = () => new Date().toISOString().slice(0, 7);

/** Last day of a YYYY-MM month, as YYYY-MM-DD. */
function monthBounds(ym: string): { from: string; to: string } | null {
  const m = ym.match(/^(\d{4})-(\d{2})$/);
  if (!m) return null;
  const last = new Date(Date.UTC(Number(m[1]), Number(m[2]), 0)).getUTCDate();
  return { from: `${ym}-01`, to: `${ym}-${String(last).padStart(2, "0")}` };
}

export default function MargLedgerListingPage() {
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(false);
  const [years, setYears] = useState<FinancialYear[]>([]);
  const [mode, setMode] = useState<PeriodMode>("FY");
  const [fyId, setFyId] = useState("");
  const [month, setMonth] = useState(thisMonth);
  const [rangeFrom, setRangeFrom] = useState("");
  const [rangeTo, setRangeTo] = useState("");
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  // Parties and financial years for the active company. A ?ledgerId= in the URL
  // (from the "View Ledger" button on Ledger Creation) picks that party.
  const loadLedgers = useCallback(async () => {
    if (!activeCompanyId) {
      setLedgers([]);
      setSelectedId("");
      setStatement(null);
      setYears([]);
      return;
    }
    const [lRes, fyRes] = await Promise.all([
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/financial-years?companyId=${activeCompanyId}`),
    ]);
    const [lJson, fyJson] = await Promise.all([lRes.json().catch(() => ({})), fyRes.json().catch(() => ({}))]);
    if (lRes.ok) {
      const list: Ledger[] = lJson.data || [];
      setLedgers(list);
      const wanted = new URLSearchParams(window.location.search).get("ledgerId");
      setSelectedId(wanted && list.some((l) => l._id === wanted) ? wanted : list[0]?._id || "");
      if (list.length === 0) setStatement(null);
    }
    if (fyRes.ok) {
      const fys: FinancialYear[] = fyJson.data || [];
      setYears(fys);
      setFyId((fys.find((y) => y.isActive) || fys[0])?._id || "");
    }
  }, [activeCompanyId]);

  useEffect(() => {
    loadLedgers();
  }, [loadLedgers]);

  /** The period the filters describe, as inclusive YYYY-MM-DD bounds (null = open-ended). */
  const period = useMemo((): { from: string | null; to: string | null; valid: boolean } => {
    if (mode === "ALL") return { from: null, to: null, valid: true };
    if (mode === "FY") {
      const fy = years.find((y) => y._id === fyId);
      return fy ? { from: isoDay(fy.startDate), to: isoDay(fy.endDate), valid: true } : { from: null, to: null, valid: years.length === 0 };
    }
    if (mode === "MONTH") {
      const b = monthBounds(month);
      return b ? { ...b, valid: true } : { from: null, to: null, valid: false };
    }
    if (rangeFrom && rangeTo && rangeFrom > rangeTo) return { from: rangeFrom, to: rangeTo, valid: false };
    return { from: rangeFrom || null, to: rangeTo || null, valid: true };
  }, [mode, years, fyId, month, rangeFrom, rangeTo]);

  useEffect(() => {
    if (!selectedId || !activeCompanyId || !period.valid) return;
    const qs = new URLSearchParams({ ledgerId: selectedId, companyId: activeCompanyId });
    if (period.from) qs.set("from", period.from);
    if (period.to) qs.set("to", period.to);
    let cancelled = false;
    setLoading(true);
    fetch(`/api/v1/marg/ledgers?${qs.toString()}`)
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (cancelled) return;
        if (!r.ok) toast.error(j.error || "Failed to load ledger statement");
        else setStatement(j.statement || null);
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [selectedId, activeCompanyId, period]);

  const partyOptions: SearchableOption[] = ledgers.map((l) => ({
    value: l._id,
    label: l.name,
    sublabel: [l.group === "SUNDRY_DEBTOR" ? "Customer" : "Supplier", l.city, l.gstin].filter(Boolean).join(" · "),
  }));
  const fyOptions: SearchableOption[] = years.map((y) => ({
    value: y._id,
    label: `FY ${y.label}`,
    sublabel: y.isActive ? "Active" : undefined,
  }));

  const periodText =
    statement?.from || statement?.to
      ? `${statement.from ? fmtDate(statement.from) : "Beginning"} to ${statement.to ? fmtDate(statement.to) : "Today"}`
      : "All time";

  let running = statement?.openingBalance ?? 0;

  return (
    <div className="space-y-5">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div>
        <h1 className="text-xl font-semibold text-slate-900">9. Ledger Account Listing &amp; Statement</h1>
        <p className="text-xs text-slate-500">
          Pick a customer or supplier and a period to see every bill, receipt, payment and return with a running balance.
        </p>
      </div>

      {/* Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <Label className="mb-1.5 block text-xs">Party Ledger</Label>
            <SearchableSelect
              value={selectedId}
              onChange={setSelectedId}
              options={partyOptions}
              placeholder="Select party ledger..."
              searchPlaceholder="Type party name, city or GSTIN..."
            />
          </div>
          <div className="md:col-span-2">
            <Label className="mb-1.5 block text-xs">Period</Label>
            <div className="inline-flex h-9 w-full rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {PERIOD_MODES.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => setMode(m.value)}
                  className={`flex-1 rounded-md px-2 text-xs font-medium transition-colors ${
                    mode === m.value ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          {mode === "FY" && (
            <div className="md:col-span-2">
              <Label className="mb-1.5 block text-xs">Financial Year</Label>
              <SearchableSelect value={fyId} onChange={setFyId} options={fyOptions} placeholder="Select financial year..." />
            </div>
          )}
          {mode === "MONTH" && (
            <div className="md:col-span-1">
              <Label className="mb-1.5 block text-xs">Month</Label>
              <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="h-9 text-xs" />
            </div>
          )}
          {mode === "RANGE" && (
            <>
              <div>
                <Label className="mb-1.5 block text-xs">From</Label>
                <Input type="date" value={rangeFrom} max={rangeTo || undefined} onChange={(e) => setRangeFrom(e.target.value)} className="h-9 text-xs" />
              </div>
              <div>
                <Label className="mb-1.5 block text-xs">To</Label>
                <Input type="date" value={rangeTo} min={rangeFrom || undefined} onChange={(e) => setRangeTo(e.target.value)} className="h-9 text-xs" />
              </div>
            </>
          )}
        </div>
        {!period.valid && mode === "RANGE" && (
          <p className="mt-2 text-[11px] text-red-600">&ldquo;From&rdquo; date must be on or before &ldquo;To&rdquo; date.</p>
        )}
      </div>

      {statement && (
        <>
          <div className="grid grid-cols-2 gap-3 text-xs lg:grid-cols-4">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Opening Balance</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900">{drCr(statement.openingBalance)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Total Debit (Dr)</div>
              <div className="mt-1 font-mono text-lg font-bold text-slate-900">{inr(statement.totalDebit)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Total Credit (Cr)</div>
              <div className="mt-1 font-mono text-lg font-bold text-emerald-700">{inr(statement.totalCredit)}</div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="text-slate-500">Closing Balance</div>
              <div className={`mt-1 font-mono text-lg font-bold ${statement.closingBalance >= 0 ? "text-blue-700" : "text-red-600"}`}>
                {drCr(statement.closingBalance)}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
                <BookOpen className="h-4 w-4" /> Ledger Statement: {statement.ledger?.name}
                {loading && <Loader2 className="ml-1 h-3.5 w-3.5 animate-spin text-slate-400" />}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500">
                <CalendarRange className="h-3.5 w-3.5" /> {periodText}
              </div>
            </div>
            <table className="w-full border-collapse text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                <tr className="[&>th]:border-r [&>th]:border-slate-200 [&>th]:px-3 [&>th]:py-2.5 [&>th:last-child]:border-r-0">
                  <th className="whitespace-nowrap">Date</th>
                  <th className="whitespace-nowrap">Ref #</th>
                  <th>Particulars</th>
                  <th className="whitespace-nowrap text-right">Debit (Dr)</th>
                  <th className="whitespace-nowrap text-right">Credit (Cr)</th>
                  <th className="whitespace-nowrap text-right">Running Balance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 [&_td]:border-r [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2 [&_td:last-child]:border-r-0">
                <tr className="bg-slate-50/60 font-medium text-slate-700">
                  <td className="whitespace-nowrap">{statement.from ? fmtDate(statement.from) : "—"}</td>
                  <td />
                  <td>{statement.from ? "Opening Balance b/f" : "Opening Balance"}</td>
                  <td className="text-right font-mono">{statement.openingBalance > 0 ? inr(statement.openingBalance) : ""}</td>
                  <td className="text-right font-mono text-emerald-700">{statement.openingBalance < 0 ? inr(statement.openingBalance) : ""}</td>
                  <td className="whitespace-nowrap text-right font-mono font-semibold">{drCr(statement.openingBalance)}</td>
                </tr>
                {statement.entries.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-slate-400">
                      No transactions in this period.
                    </td>
                  </tr>
                ) : (
                  statement.entries.map((e, i) => {
                    running += e.debit - e.credit;
                    return (
                      <tr key={`${e.refNo}-${i}`} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap">{fmtDate(e.date)}</td>
                        <td className="whitespace-nowrap font-mono">{e.refNo}</td>
                        <td>{e.particulars}</td>
                        <td className="whitespace-nowrap text-right font-mono">{e.debit > 0 ? inr(e.debit) : ""}</td>
                        <td className="whitespace-nowrap text-right font-mono text-emerald-700">{e.credit > 0 ? inr(e.credit) : ""}</td>
                        <td className="whitespace-nowrap text-right font-mono font-semibold">{drCr(running)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-300 bg-slate-50 font-semibold text-slate-900 [&_td]:border-r [&_td]:border-slate-200 [&_td]:px-3 [&_td]:py-2.5 [&_td:last-child]:border-r-0">
                <tr>
                  <td colSpan={3}>Closing Balance{statement.to ? ` as on ${fmtDate(statement.to)}` : ""}</td>
                  <td className="whitespace-nowrap text-right font-mono">{inr(statement.totalDebit)}</td>
                  <td className="whitespace-nowrap text-right font-mono text-emerald-700">{inr(statement.totalCredit)}</td>
                  <td className="whitespace-nowrap text-right font-mono">{drCr(statement.closingBalance)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
