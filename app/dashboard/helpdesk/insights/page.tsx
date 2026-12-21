"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, CheckCircle2, Clock, AlertCircle, Search, Ticket } from "lucide-react";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { Input } from "@/components/ui/input";

type InsightsPayload = {
  summary: {
    total: number;
    pending: number;
    overdue: number;
    resolved: number;
    slaCompliant: number;
    avgFirstResponseMinutes: number;
    avgResolutionMinutes: number;
  };
  breakdowns: {
    status: Record<string, number>;
    priority: Record<string, number>;
    channel: Record<string, number>;
    agent: Record<string, number>;
  };
  perTicketAnalytics: {
    _id: string;
    ticketNumber: string;
    subject: string;
    status: string;
    priority: string;
    assignedToName: string;
    firstResponseMinutes: number | null;
    resolutionTimestamp: string | null;
    resolutionMinutes: number | null;
    customerMessages: number;
    agentReplies: number;
    internalComments: number;
    timeOnHoldMinutes: number;
    slaBreached: boolean;
  }[];
};

export default function HelpdeskInsightsPage() {
  const [data, setData] = useState<InsightsPayload | null>(null);
  const [startDate, setStartDate] = useState<string | undefined>(undefined);
  const [endDate, setEndDate] = useState<string | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (startDate) qs.set("startDate", startDate);
    if (endDate) qs.set("endDate", endDate);
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (priorityFilter !== "ALL") qs.set("priority", priorityFilter);
    if (search.trim()) qs.set("search", search.trim());
    const q = qs.toString();
    const res = await fetch(`/api/v1/helpdesk/insights${q ? `?${q}` : ""}`);
    const json = await res.json();
    if (res.ok) setData(json);
  }, [startDate, endDate, statusFilter, priorityFilter, search]);

  useEffect(() => {
    const t = setTimeout(() => load(), 250);
    return () => clearTimeout(t);
  }, [load]);

  if (!data) return <div className="p-8 text-xs text-slate-500">Loading helpdesk insights...</div>;

  const { summary, breakdowns, perTicketAnalytics } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Insights & Reporting</h1>
          <p className="text-xs text-slate-500">
            Team dashboard for pending/resolved volume, response times, and per-ticket granular analytics.
          </p>
        </div>
        <div className="w-60">
          <DateRangeFilter
            placeholder="Filter by Date Range"
            allowFutureDates={false}
            onDateRangeChange={(_s, _e, sStr, eStr) => {
              setStartDate(sStr);
              setEndDate(eStr);
            }}
          />
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket #, subject, customer, or agent..."
            className="pl-8 h-8 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 text-xs border border-slate-200 rounded-md px-2 bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="OPEN">OPEN</option>
          <option value="REPLIED">REPLIED</option>
          <option value="ON_HOLD">ON_HOLD</option>
          <option value="RESOLVED">RESOLVED</option>
          <option value="OVERDUE">OVERDUE</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="h-8 text-xs border border-slate-200 rounded-md px-2 bg-white"
        >
          <option value="ALL">All Priorities</option>
          <option value="LOW">LOW</option>
          <option value="MEDIUM">MEDIUM</option>
          <option value="HIGH">HIGH</option>
          <option value="URGENT">URGENT</option>
        </select>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><Ticket className="h-3.5 w-3.5" /> Ticket Volume</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{summary.total}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-blue-600" /> Pending</div>
          <div className="text-2xl font-bold text-blue-700 mt-1">{summary.pending}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><AlertCircle className="h-3.5 w-3.5 text-red-600" /> Overdue</div>
          <div className="text-2xl font-bold text-red-600 mt-1">{summary.overdue}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> Resolved</div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">{summary.resolved}</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Avg First Response</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{summary.avgFirstResponseMinutes}m</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-3.5">
          <div className="text-[11px] text-slate-500">Avg Resolution</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{summary.avgResolutionMinutes}m</div>
        </div>
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
        {[
          { title: "By Status", map: breakdowns.status },
          { title: "By Priority", map: breakdowns.priority },
          { title: "By Agent Workload", map: breakdowns.agent },
        ].map((grp) => (
          <div key={grp.title} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2">
            <div className="font-semibold text-slate-900 flex items-center gap-1.5">
              <BarChart3 className="h-3.5 w-3.5" /> {grp.title}
            </div>
            {Object.entries(grp.map).length === 0 ? (
              <div className="text-slate-400">No data</div>
            ) : (
              Object.entries(grp.map).map(([k, v]) => (
                <div key={k} className="flex items-center justify-between">
                  <span className="text-slate-600">{k}</span>
                  <span className="font-semibold text-slate-900">{v}</span>
                </div>
              ))
            )}
          </div>
        ))}
      </div>

      {/* Per-Ticket Analytics */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="text-sm font-semibold text-slate-900">Per-Ticket Analytics</div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-2">Ticket</th>
                <th className="py-2 pr-2">Subject</th>
                <th className="py-2 pr-2">First Resp (m)</th>
                <th className="py-2 pr-2">Resolved At</th>
                <th className="py-2 pr-2">Cust Msgs</th>
                <th className="py-2 pr-2">Agent Replies</th>
                <th className="py-2 pr-2">Internal Notes</th>
                <th className="py-2">On Hold (m)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {perTicketAnalytics.map((t) => (
                <tr key={t._id}>
                  <td className="py-2 pr-2 font-mono">{t.ticketNumber}</td>
                  <td className="py-2 pr-2 font-medium text-slate-900 max-w-[200px] truncate">{t.subject}</td>
                  <td className="py-2 pr-2">{t.firstResponseMinutes !== null ? `${t.firstResponseMinutes}m` : "—"}</td>
                  <td className="py-2 pr-2">{t.resolutionTimestamp ? new Date(t.resolutionTimestamp).toLocaleString() : "—"}</td>
                  <td className="py-2 pr-2">{t.customerMessages}</td>
                  <td className="py-2 pr-2">{t.agentReplies}</td>
                  <td className="py-2 pr-2">{t.internalComments}</td>
                  <td className="py-2">{t.timeOnHoldMinutes}m</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
