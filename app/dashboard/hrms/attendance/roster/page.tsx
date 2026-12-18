"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarRange, Clock, History, Plus, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";
import type { SessionUser } from "@/types/auth.types";

interface RosterEmployee {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  designation: string;
  organizationName: string;
  departmentName: string;
  activePolicy: {
    _id: string;
    name: string;
    policyType: string;
    checkInTime: string;
    checkOutTime: string;
  } | null;
  shiftHistory: {
    attendancePolicyId?: string;
    policyName?: string;
    effectiveFrom: string;
    effectiveTo?: string | null;
  }[];
}

interface PolicyOption {
  _id: string;
  name: string;
  policyType: string;
  checkInTime: string;
  checkOutTime: string;
  scopeLevel: string;
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

export default function EmployeeRosterPage() {
  const queryClient = useQueryClient();
  const noopFetchNext = () => {};

  const [orgFilter, setOrgFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [search, setSearch] = useState("");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");

  const [isAssignOpen, setIsAssignOpen] = useState(false);
  const [historyTarget, setHistoryTarget] = useState<RosterEmployee | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [attendancePolicyId, setAttendancePolicyId] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [effectiveTo, setEffectiveTo] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const actor = meData?.user;
  const canAssign = (actor?.hierarchyLevel ?? 7) <= 5;

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const { data, isLoading } = useQuery<{
    date: string;
    employees: RosterEmployee[];
    policies: PolicyOption[];
  }>({
    queryKey: ["hrms-v2-roster", orgFilter, deptFilter, search],
    queryFn: async () => {
      const qs = new URLSearchParams({
        organizationName: orgFilter,
        orgUnitId: deptFilter,
        search,
      });
      const res = await fetch(`/api/v1/hrms/attendance/roster?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load employee roster");
      return res.json();
    },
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

  const assignableEmployees = useMemo(
    () => (data?.employees ?? []).filter((e) => e.userId !== actor?.id),
    [data?.employees, actor?.id]
  );

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attendancePolicyId || selectedEmpIds.length === 0) {
      toast.error("Select an Attendance Policy / Shift and at least one employee");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/attendance/roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileIds: selectedEmpIds,
          attendancePolicyId,
          effectiveFrom,
          effectiveTo: effectiveTo || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to assign roster");
      toast.success(`Updated shift roster for ${body.updatedCount} employees`);
      setIsAssignOpen(false);
      setSelectedEmpIds([]);
      queryClient.invalidateQueries({ queryKey: ["hrms-v2-roster"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Assignment failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Employee Roster &amp; Multi-Shift Scheduling
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Assign Shift-Wise or Flexible Attendance Policies to employees with immutable effective-dated shift history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/hrms/attendance/policies">
            <Button variant="outline" size="sm" className="h-9">
              <Clock className="h-3.5 w-3.5 mr-1.5" />
              Manage Shift Policies
            </Button>
          </Link>
          {canAssign && (
            <Button
              size="sm"
              onClick={() => setIsAssignOpen(true)}
              className="h-9 bg-slate-900 text-white"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Assign Shift Policy
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search employee name, ID, designation..."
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

      {/* Roster Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-left font-semibold">
                  Organisation / Dept
                </th>
                <th className="px-4 py-3 text-left font-semibold">
                  Active Shift Policy ({data?.date})
                </th>
                <th className="px-4 py-3 text-center font-semibold">
                  Shift History
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-400">
                    Loading employee roster...
                  </td>
                </tr>
              ) : (data?.employees ?? []).length === 0 ? (
                <tr>
                  <td colSpan={4} className="p-8 text-center text-slate-400">
                    No employees found for current filter.
                  </td>
                </tr>
              ) : (
                data?.employees.map((emp) => (
                  <tr key={emp._id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">
                          {emp.fullName}
                        </span>
                        <span className="font-mono text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                          {emp.employeeId}
                        </span>
                      </div>
                      <p className="text-slate-500 mt-0.5">{emp.designation}</p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      <span className="font-medium text-slate-800 block">
                        {emp.departmentName || "—"}
                      </span>
                      <span>{emp.organizationName || "—"}</span>
                    </td>
                    <td className="px-4 py-3">
                      {emp.activePolicy ? (
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900">
                              {emp.activePolicy.name}
                            </span>
                            <Badge variant="outline" className="text-[10px]">
                              {emp.activePolicy.policyType}
                            </Badge>
                          </div>
                          <p className="font-mono text-slate-500">
                            {emp.activePolicy.checkInTime} →{" "}
                            {emp.activePolicy.checkOutTime}
                          </p>
                        </div>
                      ) : (
                        <Badge
                          variant="outline"
                          className="text-[10px] border-amber-200 bg-amber-50 text-amber-700"
                        >
                          No Policy Assigned
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[11px]"
                        onClick={() => setHistoryTarget(emp)}
                      >
                        <History className="h-3 w-3 mr-1" />
                        History ({emp.shiftHistory.length})
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Assign Shift Policy Modal */}
      <Dialog open={isAssignOpen} onOpenChange={setIsAssignOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Users className="h-4 w-4" />
              Assign Shift Policy to Roster
            </DialogTitle>
            <DialogDescription>
              Appends an immutable effective-dated shift entry to each selected employee&apos;s roster history.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAssign} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Attendance Policy / Shift *</Label>
              <select
                required
                value={attendancePolicyId}
                onChange={(e) => setAttendancePolicyId(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">Select Shift / Attendance Policy...</option>
                {(data?.policies ?? []).map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.policyType} · {p.checkInTime}–{p.checkOutTime})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Effective From *</Label>
                <Input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Effective To (Optional)</Label>
                <Input
                  type="date"
                  value={effectiveTo}
                  onChange={(e) => setEffectiveTo(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Employees ({selectedEmpIds.length} selected)</Label>
              <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {assignableEmployees.map((emp) => {
                  const checked = selectedEmpIds.includes(emp._id);
                  return (
                    <label
                      key={emp._id}
                      className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedEmpIds((prev) =>
                            e.target.checked
                              ? [...prev, emp._id]
                              : prev.filter((id) => id !== emp._id)
                          )
                        }
                      />
                      <span>
                        {emp.fullName} ({emp.employeeId} ·{" "}
                        {emp.departmentName || emp.organizationName || "Unassigned"})
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsAssignOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Assigning..." : "Assign Roster"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Immutable Shift History Modal */}
      <Dialog
        open={!!historyTarget}
        onOpenChange={(open) => !open && setHistoryTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Shift History — {historyTarget?.fullName}
            </DialogTitle>
            <DialogDescription>
              Historical attendance &amp; payroll always evaluate the active shift on that date.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {(historyTarget?.shiftHistory ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 py-4 text-center">
                No explicit roster overrides; uses Department / Organisation default policy.
              </p>
            ) : (
              historyTarget?.shiftHistory.map((h, i) => (
                <div
                  key={i}
                  className="rounded-lg border border-slate-200 p-3 text-xs flex items-center justify-between"
                >
                  <span className="font-semibold text-slate-900">
                    {h.policyName || "Shift Policy"}
                  </span>
                  <span className="font-mono text-slate-500">
                    {h.effectiveFrom} → {h.effectiveTo || "Ongoing"}
                  </span>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
