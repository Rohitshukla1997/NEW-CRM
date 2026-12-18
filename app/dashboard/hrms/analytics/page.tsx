"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";

interface AnalyticsResponse {
  month: string;
  headcount: {
    total: number;
    active: number;
    probation: number;
    exited: number;
    turnoverRate: number;
    byDepartment: { label: string; value: number }[];
  };
  attendance: {
    totalRecords: number;
    presentRate: number;
    absenteeismRate: number;
    lateCount: number;
    overtimeHours: number;
  };
  leaves: {
    pendingCount: number;
    utilizationByType: { label: string; value: number }[];
  };
  payroll: {
    canView: boolean;
    monthlyTrend: {
      payPeriod: string;
      totalGross: number;
      totalNet: number;
      employeeCount: number;
    }[];
    currentMonthNet: number | null;
  };
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

export default function HrAnalyticsPage() {
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const noopFetchNext = () => {};

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const orgOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        (orgRes?.units ?? [])
          .map((u) => u.organizationName?.trim() || "")
          .filter(Boolean)
      )
    ).sort();
    const list = [
      { value: "ALL", label: "All Organisations" },
      ...names.map((n) => ({ value: n, label: n })),
    ];
    return orgSearch
      ? list.filter((o) => o.label.toLowerCase().includes(orgSearch.toLowerCase()))
      : list;
  }, [orgRes, orgSearch]);

  const deptOptions = useMemo(() => {
    const units = (orgRes?.units ?? []).filter((u) =>
      orgFilter === "ALL" ? true : (u.organizationName || "") === orgFilter
    );
    const list = [
      { value: "ALL", label: "All Departments" },
      ...units.map((u) => ({ value: u._id, label: u.name })),
    ];
    return deptSearch
      ? list.filter((d) => d.label.toLowerCase().includes(deptSearch.toLowerCase()))
      : list;
  }, [orgRes, orgFilter, deptSearch]);

  const { data, isLoading } = useQuery<AnalyticsResponse>({
    queryKey: ["hrms-analytics", orgFilter, deptFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        organizationName: orgFilter,
        orgUnitId: deptFilter,
      });
      const res = await fetch(`/api/v1/hrms/analytics?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              HR Analytics
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Workforce headcount, turnover, attendance rates, leave utilization, and payroll expenditure trends.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
            <InfiniteScrollSelect
              value={orgFilter}
              onChange={(val) => {
                setOrgFilter(val || "ALL");
                setDeptFilter("ALL");
              }}
              onSearchChange={setOrgSearch}
              options={orgOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Organisations"
              selectedLabel={
                orgOptions.find((o) => o.value === orgFilter)?.label
              }
            />
          </div>
          <div className="w-52">
            <InfiniteScrollSelect
              value={deptFilter}
              onChange={(val) => setDeptFilter(val || "ALL")}
              onSearchChange={setDeptSearch}
              options={deptOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Departments"
              selectedLabel={
                deptOptions.find((d) => d.value === deptFilter)?.label
              }
            />
          </div>
        </div>
      </div>

      {/* Top Analytics KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs text-slate-500">Headcount & Turnover</span>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {isLoading ? "—" : data?.headcount.total ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Turnover: {data?.headcount.turnoverRate ?? 0}% ({data?.headcount.exited ?? 0} exited)
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs text-slate-500">Attendance Present Rate</span>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {isLoading ? "—" : `${data?.attendance.presentRate ?? 0}%`}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Absenteeism: {data?.attendance.absenteeismRate ?? 0}% · OT:{" "}
            {data?.attendance.overtimeHours ?? 0}h
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs text-slate-500">Pending Leave Requests</span>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {isLoading ? "—" : data?.leaves.pendingCount ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Awaiting hierarchical approval
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <span className="text-xs text-slate-500">
            Current Month Net Payroll
          </span>
          <p className="text-2xl font-bold text-slate-900 mt-1">
            {isLoading
              ? "—"
              : data?.payroll.canView && data.payroll.currentMonthNet !== null
                ? `₹${data.payroll.currentMonthNet.toLocaleString("en-IN")}`
                : "Restricted"}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">Period: {data?.month}</p>
        </div>
      </div>

      {/* Department Headcount & Leave Utilization */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            Department Headcount
          </h3>
          <div className="space-y-3">
            {(data?.headcount.byDepartment ?? []).map((d) => (
              <div key={d.label} className="flex items-center justify-between text-xs">
                <span className="font-medium text-slate-700">{d.label}</span>
                <span className="font-mono font-semibold text-slate-900">
                  {d.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-4">
            Approved Leave Utilization (Days)
          </h3>
          <div className="space-y-3">
            {(data?.leaves.utilizationByType ?? []).length === 0 ? (
              <p className="text-xs text-slate-400">No approved leaves yet.</p>
            ) : (
              data?.leaves.utilizationByType.map((l) => (
                <div key={l.label} className="flex items-center justify-between text-xs">
                  <span className="font-mono font-medium text-slate-700">
                    {l.label}
                  </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {l.value} days
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Monthly Payroll Trend */}
      {data?.payroll.canView && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h3 className="text-sm font-semibold text-slate-900">
              Monthly Payroll Expenditure Trend
            </h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">Pay Period</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Employees</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Gross Total</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Net Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.payroll.monthlyTrend.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="p-6 text-center text-slate-400">
                      No payroll runs recorded yet.
                    </td>
                  </tr>
                ) : (
                  data.payroll.monthlyTrend.map((m) => (
                    <tr key={m.payPeriod}>
                      <td className="px-4 py-2.5 font-mono font-semibold">
                        {m.payPeriod}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        {m.employeeCount}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono">
                        ₹{m.totalGross.toLocaleString("en-IN")}
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono font-semibold">
                        ₹{m.totalNet.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
