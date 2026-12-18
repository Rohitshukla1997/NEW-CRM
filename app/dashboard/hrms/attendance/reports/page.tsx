"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, BarChart3, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";

interface ReportResponse {
  month: string;
  totals: {
    totalRecords: number;
    present: number;
    absent: number;
    halfDay: number;
    late: number;
    onLeave: number;
    wfh: number;
    missingPunch: number;
    totalOvertimeMinutes: number;
    totalWorkingMinutes: number;
  };
  employeeRollup: {
    employeeId: string;
    fullName: string;
    department: string;
    organizationName: string;
    present: number;
    absent: number;
    halfDay: number;
    late: number;
    onLeave: number;
    wfh: number;
    missingPunch: number;
    totalWorkingMinutes: number;
    overtimeMinutes: number;
  }[];
  departmentComparison: {
    department: string;
    total: number;
    present: number;
    absent: number;
    late: number;
    overtimeMinutes: number;
  }[];
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

export default function AttendanceReportsPage() {
  const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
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

  const { data, isLoading } = useQuery<ReportResponse>({
    queryKey: ["hrms-attendance-reports", month, orgFilter, deptFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        month,
        organizationName: orgFilter,
        orgUnitId: deptFilter,
      });
      const res = await fetch(`/api/v1/hrms/attendance/reports?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load reports");
      return res.json();
    },
  });

  const handleExportCsv = () => {
    if (!data?.employeeRollup?.length) return;
    const header = [
      "EmployeeID",
      "FullName",
      "Department",
      "Organisation",
      "Present",
      "Absent",
      "HalfDay",
      "Late",
      "OnLeave",
      "WFH",
      "MissingPunch",
      "WorkingHours",
      "OvertimeHours",
    ].join(",");

    const lines = data.employeeRollup.map((r) =>
      [
        r.employeeId,
        `"${r.fullName.replace(/"/g, '""')}"`,
        `"${r.department.replace(/"/g, '""')}"`,
        `"${r.organizationName.replace(/"/g, '""')}"`,
        r.present,
        r.absent,
        r.halfDay,
        r.late,
        r.onLeave,
        r.wfh,
        r.missingPunch,
        (r.totalWorkingMinutes / 60).toFixed(2),
        (r.overtimeMinutes / 60).toFixed(2),
      ].join(",")
    );

    const blob = new Blob([[header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-report-${month}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Attendance Reports
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Monthly attendance rollups, department comparisons, late arrivals, missing punches, and overtime hours.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/hrms/attendance">
            <Button variant="outline" size="sm" className="h-9">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Back to Register
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={handleExportCsv}
            disabled={!data?.employeeRollup?.length}
            className="h-9 bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export CSV
          </Button>
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <Input
          type="month"
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="h-9"
        />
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
          selectedLabel={orgOptions.find((o) => o.value === orgFilter)?.label}
        />
        <InfiniteScrollSelect
          value={deptFilter}
          onChange={(val) => setDeptFilter(val || "ALL")}
          onSearchChange={setDeptSearch}
          options={deptOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Departments"
          selectedLabel={deptOptions.find((d) => d.value === deptFilter)?.label}
        />
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Present</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {data?.totals.present ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Absent</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {data?.totals.absent ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Late Arrivals</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {data?.totals.late ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Missing Punches</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {data?.totals.missingPunch ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Total Work Hours</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {((data?.totals.totalWorkingMinutes ?? 0) / 60).toFixed(1)}h
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <span className="text-[11px] text-slate-500">Overtime Hours</span>
          <p className="text-xl font-bold text-slate-900 mt-1">
            {((data?.totals.totalOvertimeMinutes ?? 0) / 60).toFixed(1)}h
          </p>
        </div>
      </div>

      {/* Department Comparison */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Department Attendance Comparison
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Department</th>
                <th className="px-4 py-2.5 text-right font-semibold">Records</th>
                <th className="px-4 py-2.5 text-right font-semibold">Present / WFH</th>
                <th className="px-4 py-2.5 text-right font-semibold">Absent</th>
                <th className="px-4 py-2.5 text-right font-semibold">Late</th>
                <th className="px-4 py-2.5 text-right font-semibold">Overtime (h)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">
                    Loading report...
                  </td>
                </tr>
              ) : (data?.departmentComparison ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-slate-400">
                    No attendance records for {month}.
                  </td>
                </tr>
              ) : (
                data?.departmentComparison.map((d) => (
                  <tr key={d.department}>
                    <td className="px-4 py-2.5 font-medium text-slate-900">
                      {d.department}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{d.total}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{d.present}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{d.absent}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{d.late}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(d.overtimeMinutes / 60).toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Employee Monthly Rollup */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Employee Monthly Rollup
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">Employee</th>
                <th className="px-4 py-2.5 text-left font-semibold">Department</th>
                <th className="px-4 py-2.5 text-right font-semibold">Present</th>
                <th className="px-4 py-2.5 text-right font-semibold">Absent</th>
                <th className="px-4 py-2.5 text-right font-semibold">Late</th>
                <th className="px-4 py-2.5 text-right font-semibold">WFH</th>
                <th className="px-4 py-2.5 text-right font-semibold">Missing Punch</th>
                <th className="px-4 py-2.5 text-right font-semibold">Work (h)</th>
                <th className="px-4 py-2.5 text-right font-semibold">OT (h)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(data?.employeeRollup ?? []).length === 0 ? (
                <tr>
                  <td colSpan={9} className="p-6 text-center text-slate-400">
                    No employee data for {month}.
                  </td>
                </tr>
              ) : (
                data?.employeeRollup.map((r) => (
                  <tr key={r.employeeId}>
                    <td className="px-4 py-2.5">
                      <span className="font-medium text-slate-900">
                        {r.fullName}
                      </span>{" "}
                      <span className="font-mono text-[11px] text-slate-400">
                        {r.employeeId}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{r.department}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{r.present}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{r.absent}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{r.late}</td>
                    <td className="px-4 py-2.5 text-right font-mono">{r.wfh}</td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {r.missingPunch}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(r.totalWorkingMinutes / 60).toFixed(1)}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">
                      {(r.overtimeMinutes / 60).toFixed(1)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
