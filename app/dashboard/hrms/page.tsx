"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowRight,
  Building2,
  CalendarClock,
  IndianRupee,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";

interface DistributionItem {
  label: string;
  value: number;
}

interface DashboardResponse {
  kpis: {
    totalEmployees: number;
    activeCount: number;
    probationCount: number;
    onLeaveCount: number;
    noticeCount: number;
    exitedCount: number;
    newJoinersThisMonth: number;
    totalMonthlyBasePayroll: number | null;
  };
  distributions: {
    status: DistributionItem[];
    departments: DistributionItem[];
    organizations: DistributionItem[];
    employmentTypes: DistributionItem[];
  };
  recentJoiners: {
    _id: string;
    employeeId: string;
    fullName: string;
    designation: string;
    organizationName: string;
    departmentName: string;
    joiningDate: string;
    status: string;
  }[];
  recentAssignments: {
    _id: string;
    employeeName: string;
    employeeId: string;
    changeType: string;
    designation: string;
    organizationName: string;
    effectiveFrom: string;
    reason: string;
  }[];
  scope: {
    isUnrestricted: boolean;
    actorLevel: number;
    actorTier: string;
  };
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

const STATUS_BADGE: Record<string, string> = {
  ACTIVE: "border-emerald-200 bg-emerald-50 text-emerald-700",
  PROBATION: "border-amber-200 bg-amber-50 text-amber-700",
  ON_LEAVE: "border-sky-200 bg-sky-50 text-sky-700",
  NOTICE: "border-orange-200 bg-orange-50 text-orange-700",
  EXITED: "border-slate-200 bg-slate-100 text-slate-600",
};

function DistributionBarList({
  title,
  items,
  emptyLabel,
}: {
  title: string;
  items: DistributionItem[];
  emptyLabel: string;
}) {
  const maxVal = Math.max(1, ...items.map((i) => i.value));
  const total = items.reduce((acc, i) => acc + i.value, 0);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <span className="text-xs text-slate-500">{total} total</span>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400 py-6 text-center">{emptyLabel}</p>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const pct = Math.round((item.value / maxVal) * 100);
            return (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 truncate pr-3">
                    {item.label}
                  </span>
                  <span className="font-mono text-slate-600 shrink-0">
                    {item.value}
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-slate-900"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function HrmsDashboardPage() {
  const [organizationName, setOrganizationName] = useState("ALL");
  const [orgUnitId, setOrgUnitId] = useState("ALL");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const noopFetchNext = () => {};

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const orgOptions = useMemo(() => {
    const uniqueOrgs = Array.from(
      new Set(
        (orgRes?.units ?? [])
          .map((u) => u.organizationName?.trim() || "")
          .filter(Boolean)
      )
    ).sort();
    const list = [
      { value: "ALL", label: "All Organisations" },
      ...uniqueOrgs.map((name) => ({ value: name, label: name })),
    ];
    if (!orgSearch) return list;
    return list.filter((o) =>
      o.label.toLowerCase().includes(orgSearch.toLowerCase())
    );
  }, [orgRes, orgSearch]);

  const deptOptions = useMemo(() => {
    const units = (orgRes?.units ?? []).filter((u) =>
      organizationName === "ALL"
        ? true
        : (u.organizationName || "") === organizationName
    );
    const list = [
      { value: "ALL", label: "All Departments" },
      ...units.map((u) => ({
        value: u._id,
        label: u.organizationName ? `${u.name} (${u.organizationName})` : u.name,
      })),
    ];
    if (!deptSearch) return list;
    return list.filter((d) =>
      d.label.toLowerCase().includes(deptSearch.toLowerCase())
    );
  }, [orgRes, organizationName, deptSearch]);

  const { data, isLoading, refetch, isFetching } = useQuery<DashboardResponse>({
    queryKey: ["hrms-dashboard", organizationName, orgUnitId],
    queryFn: async () => {
      const qs = new URLSearchParams();
      if (organizationName !== "ALL") qs.set("organizationName", organizationName);
      if (orgUnitId !== "ALL") qs.set("orgUnitId", orgUnitId);
      const res = await fetch(`/api/v1/hrms/dashboard?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to load HRMS dashboard");
      }
      return res.json();
    },
  });

  const kpis = data?.kpis;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              HRMS Dashboard
            </h1>
            {data?.scope && (
              <Badge
                variant="outline"
                className="border-slate-200 bg-slate-50 text-slate-700 text-[11px]"
              >
                <ShieldCheck className="h-3 w-3 mr-1" />
                L{data.scope.actorLevel} ·{" "}
                {data.scope.isUnrestricted ? "Tenant Wide" : "Hierarchy Scoped"}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Workforce overview, departmental distribution, and assignment activity scoped to your authority.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-52">
            <InfiniteScrollSelect
              value={organizationName}
              onChange={(val) => {
                setOrganizationName(val || "ALL");
                setOrgUnitId("ALL");
              }}
              onSearchChange={setOrgSearch}
              options={orgOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Organisations"
              selectedLabel={
                orgOptions.find((o) => o.value === organizationName)?.label
              }
            />
          </div>
          <div className="w-56">
            <InfiniteScrollSelect
              value={orgUnitId}
              onChange={(val) => setOrgUnitId(val || "ALL")}
              onSearchChange={setDeptSearch}
              options={deptOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Departments"
              selectedLabel={
                deptOptions.find((d) => d.value === orgUnitId)?.label
              }
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-9"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 mr-1.5 ${isFetching ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
          <Link href="/dashboard/hrms/employees">
            <Button size="sm" className="h-9 bg-slate-900 hover:bg-slate-800 text-white">
              Manage Employees
              <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
            </Button>
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Total Employees
            </span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {isLoading ? "—" : kpis?.totalEmployees ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis?.activeCount ?? 0} Active · {kpis?.probationCount ?? 0} Probation
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Leave / Notice / Exited
            </span>
            <CalendarClock className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {isLoading
              ? "—"
              : (kpis?.onLeaveCount ?? 0) + (kpis?.noticeCount ?? 0)}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {kpis?.onLeaveCount ?? 0} On Leave · {kpis?.noticeCount ?? 0} Notice ·{" "}
            {kpis?.exitedCount ?? 0} Exited
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              New Joiners (This Month)
            </span>
            <UserPlus className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {isLoading ? "—" : kpis?.newJoinersThisMonth ?? 0}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Onboarded inside current month
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">
              Monthly Base Payroll
            </span>
            <IndianRupee className="h-4 w-4 text-slate-400" />
          </div>
          <p className="text-2xl font-bold text-slate-900 mt-2">
            {isLoading
              ? "—"
              : kpis?.totalMonthlyBasePayroll === null ||
                  kpis?.totalMonthlyBasePayroll === undefined
                ? "Restricted"
                : `₹${kpis.totalMonthlyBasePayroll.toLocaleString("en-IN")}`}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            Active & probation workforce base CTC
          </p>
        </div>
      </div>

      {/* Distributions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <DistributionBarList
          title="Department Distribution"
          items={data?.distributions.departments ?? []}
          emptyLabel="No department assignments yet."
        />
        <DistributionBarList
          title="Organisation Headcount"
          items={data?.distributions.organizations ?? []}
          emptyLabel="No organisations found."
        />
        <DistributionBarList
          title="Workforce Status Breakdown"
          items={data?.distributions.status ?? []}
          emptyLabel="No employee records."
        />
      </div>

      {/* Recent Joiners & Assignment History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Employees
              </h3>
            </div>
            <Link
              href="/dashboard/hrms/employees"
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              View Directory
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentJoiners ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No employees in your current scope.
              </p>
            ) : (
              data?.recentJoiners.map((emp) => (
                <div
                  key={emp._id}
                  className="py-2.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {emp.fullName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400">
                        {emp.employeeId}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate">
                      {emp.designation}
                      {emp.departmentName ? ` · ${emp.departmentName}` : ""}
                      {emp.organizationName ? ` · ${emp.organizationName}` : ""}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={`text-[10px] shrink-0 ${
                      STATUS_BADGE[emp.status] ?? STATUS_BADGE.ACTIVE
                    }`}
                  >
                    {emp.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-slate-600" />
              <h3 className="text-sm font-semibold text-slate-900">
                Recent Assignment & Transfer Log
              </h3>
            </div>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentAssignments ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                No assignment changes recorded yet.
              </p>
            ) : (
              data?.recentAssignments.map((item) => (
                <div
                  key={item._id}
                  className="py-2.5 flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {item.employeeName}
                      </span>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-slate-200 bg-slate-50 text-slate-700"
                      >
                        {item.changeType}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {item.designation}
                      {item.organizationName ? ` · ${item.organizationName}` : ""}
                      {item.reason ? ` — ${item.reason}` : ""}
                    </p>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {item.effectiveFrom}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
