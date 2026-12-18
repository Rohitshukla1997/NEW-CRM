"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, Power, ShieldCheck, Trash2 } from "lucide-react";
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

interface AttendancePolicyRow {
  _id: string;
  name: string;
  policyType: "SHIFT_WISE" | "FLEXIBLE";
  scopeLevel: "DEPARTMENT" | "ORGANIZATION" | "TENANT_DEFAULT";
  organizationName?: string;
  orgUnitId?: string | null;
  checkInTime: string;
  checkOutTime: string;
  requiredDailyHours: number;
  breakMinutes: number;
  maxLateInMinutes: number;
  halfDayAfterMinutes: number;
  absentAfterMinutes: number;
  isOvertimeEnabled: boolean;
  otThresholdMinutes: number;
  autoCheckoutBufferMinutes: number;
  isActive: boolean;
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

export default function AttendancePoliciesPage() {
  const queryClient = useQueryClient();
  const noopFetchNext = () => {};

  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [policyType, setPolicyType] = useState<"SHIFT_WISE" | "FLEXIBLE">("SHIFT_WISE");
  const [scopeLevel, setScopeLevel] = useState<
    "ORGANIZATION" | "DEPARTMENT" | "TENANT_DEFAULT"
  >("ORGANIZATION");
  const [organizationName, setOrganizationName] = useState("");
  const [orgUnitId, setOrgUnitId] = useState("");
  const [checkInTime, setCheckInTime] = useState("10:00");
  const [checkOutTime, setCheckOutTime] = useState("19:00");
  const [requiredDailyHours, setRequiredDailyHours] = useState("8");
  const [breakMinutes, setBreakMinutes] = useState("60");
  const [maxLateInMinutes, setMaxLateInMinutes] = useState("15");
  const [halfDayAfterMinutes, setHalfDayAfterMinutes] = useState("120");
  const [absentAfterMinutes, setAbsentAfterMinutes] = useState("0");
  const [isOvertimeEnabled, setIsOvertimeEnabled] = useState(true);
  const [otThresholdMinutes, setOtThresholdMinutes] = useState("60");
  const [autoCheckoutBufferMinutes, setAutoCheckoutBufferMinutes] = useState("240");

  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const canManage = (meData?.user?.hierarchyLevel ?? 7) <= 4;

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const { data, isLoading } = useQuery<{ policies: AttendancePolicyRow[] }>({
    queryKey: ["hrms-attendance-policies"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/attendance/policies");
      if (!res.ok) throw new Error("Failed to load policies");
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
    const list = names.map((n) => ({ value: n, label: n }));
    return orgSearch
      ? list.filter((o) => o.label.toLowerCase().includes(orgSearch.toLowerCase()))
      : list;
  }, [orgRes, orgSearch]);

  const deptOptions = useMemo(() => {
    const list = (orgRes?.units ?? []).map((u) => ({
      value: u._id,
      label: u.organizationName ? `${u.name} (${u.organizationName})` : u.name,
    }));
    return deptSearch
      ? list.filter((d) => d.label.toLowerCase().includes(deptSearch.toLowerCase()))
      : list;
  }, [orgRes, deptSearch]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (scopeLevel === "ORGANIZATION" && !organizationName) {
      toast.error("Please select an Organisation");
      return;
    }
    if (scopeLevel === "DEPARTMENT" && !orgUnitId) {
      toast.error("Please select a Department");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/attendance/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          policyType,
          scopeLevel,
          organizationName: scopeLevel === "ORGANIZATION" ? organizationName : "",
          orgUnitId: scopeLevel === "DEPARTMENT" ? orgUnitId : null,
          checkInTime,
          checkOutTime,
          requiredDailyHours: Number(requiredDailyHours),
          breakMinutes: Number(breakMinutes),
          maxLateInMinutes: Number(maxLateInMinutes),
          halfDayAfterMinutes: Number(halfDayAfterMinutes),
          absentAfterMinutes: Number(absentAfterMinutes),
          isOvertimeEnabled,
          otThresholdMinutes: Number(otThresholdMinutes),
          autoCheckoutBufferMinutes: Number(autoCheckoutBufferMinutes),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to create policy");
      toast.success("Attendance policy saved");
      setIsOpen(false);
      setName("");
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-policies"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (p: AttendancePolicyRow) => {
    try {
      const res = await fetch("/api/v1/hrms/attendance/policies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p._id, isActive: !p.isActive }),
      });
      if (!res.ok) throw new Error("Failed");
      toast.success(`Policy ${p.isActive ? "disabled" : "enabled"}`);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-policies"] });
    } catch {
      toast.error("Update failed");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(
        `/api/v1/hrms/attendance/policies?id=${encodeURIComponent(id)}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed");
      toast.success("Policy deleted");
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-policies"] });
    } catch {
      toast.error("Delete failed");
    }
  };

  const deptNameMap = useMemo(
    () => new Map((orgRes?.units ?? []).map((u) => [u._id, u.name])),
    [orgRes]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Attendance Policies
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure Organisation &amp; Department check-in timings, grace periods, late-in, and half-day thresholds. Resolution priority: Department &gt; Organisation &gt; Tenant Default.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/hrms/attendance/manual">
            <Button variant="outline" size="sm" className="h-9">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Manual Attendance
            </Button>
          </Link>
          {canManage && (
            <Button
              size="sm"
              onClick={() => setIsOpen(true)}
              className="h-9 bg-slate-900 text-white"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Create Attendance Policy
            </Button>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Policy Name</th>
                <th className="px-4 py-3 text-left font-semibold">Scope</th>
                <th className="px-4 py-3 text-left font-semibold">Shift Window</th>
                <th className="px-4 py-3 text-left font-semibold">Grace / Thresholds</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                {canManage && (
                  <th className="px-4 py-3 text-center font-semibold">Actions</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    Loading attendance policies...
                  </td>
                </tr>
              ) : (data?.policies ?? []).length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400">
                    No attendance policies configured yet. Create a policy for your Organisation or Department before marking attendance.
                  </td>
                </tr>
              ) : (
                data?.policies.map((p) => (
                  <tr key={p._id}>
                    <td className="px-4 py-3">
                      <span className="font-semibold text-slate-900 block">
                        {p.name}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500">
                        {p.policyType ?? "SHIFT_WISE"} · {p.requiredDailyHours ?? 8}h/day · AutoOut {p.autoCheckoutBufferMinutes ?? 240}m
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px]">
                        {p.scopeLevel}
                      </Badge>
                      <span className="ml-1.5 text-slate-600">
                        {p.scopeLevel === "DEPARTMENT" && p.orgUnitId
                          ? deptNameMap.get(String(p.orgUnitId)) ?? p.organizationName
                          : p.organizationName || "All Organisations"}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-700">
                      {p.checkInTime} → {p.checkOutTime} (Break {p.breakMinutes}m)
                    </td>
                    <td className="px-4 py-3 text-slate-600">
                      Late &gt;{p.maxLateInMinutes}m · Half-Day{" "}
                      {p.halfDayAfterMinutes > 0
                        ? `>=${p.halfDayAfterMinutes}m`
                        : "Off"}{" "}
                      · Absent{" "}
                      {p.absentAfterMinutes > 0
                        ? `>=${p.absentAfterMinutes}m`
                        : "Off"}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          p.isActive
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : "border-slate-200 bg-slate-100 text-slate-500"
                        }`}
                      >
                        {p.isActive ? "ACTIVE" : "INACTIVE"}
                      </Badge>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-7 w-7"
                            onClick={() => toggleActive(p)}
                            title="Toggle Active"
                          >
                            <Power className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="outline"
                            className="h-7 w-7 text-rose-600"
                            onClick={() => handleDelete(p._id)}
                            title="Delete Policy"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Create Attendance Policy</DialogTitle>
            <DialogDescription>
              Defines check-in window, grace period, late-in, half-day, and absent rules for an Organisation or Department.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label>Policy Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. IT Engineering Shift Policy"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Policy Type *</Label>
                <select
                  value={policyType}
                  onChange={(e) =>
                    setPolicyType(e.target.value as "SHIFT_WISE" | "FLEXIBLE")
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="SHIFT_WISE">Shift-Wise (Fixed Times)</option>
                  <option value="FLEXIBLE">Flexible (Daily Hours)</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Policy Scope *</Label>
                <select
                  value={scopeLevel}
                  onChange={(e) =>
                    setScopeLevel(
                      e.target.value as
                        | "ORGANIZATION"
                        | "DEPARTMENT"
                        | "TENANT_DEFAULT"
                    )
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="ORGANIZATION">Organisation Level</option>
                  <option value="DEPARTMENT">Department Level</option>
                  <option value="TENANT_DEFAULT">Tenant Default (Fallback)</option>
                </select>
              </div>
            </div>

            {scopeLevel === "ORGANIZATION" && (
              <div className="space-y-1.5">
                <Label>Select Organisation *</Label>
                <InfiniteScrollSelect
                  value={organizationName}
                  onChange={(val) => setOrganizationName(val)}
                  onSearchChange={setOrgSearch}
                  options={orgOptions}
                  fetchNextPage={noopFetchNext}
                  placeholder="Choose organisation..."
                  selectedLabel={organizationName || undefined}
                />
              </div>
            )}

            {scopeLevel === "DEPARTMENT" && (
              <div className="space-y-1.5">
                <Label>Select Department *</Label>
                <InfiniteScrollSelect
                  value={orgUnitId}
                  onChange={(val) => setOrgUnitId(val)}
                  onSearchChange={setDeptSearch}
                  options={deptOptions}
                  fetchNextPage={noopFetchNext}
                  placeholder="Choose department..."
                  selectedLabel={
                    deptOptions.find((d) => d.value === orgUnitId)?.label
                  }
                />
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Check-In Time *</Label>
                <Input
                  type="time"
                  required
                  value={checkInTime}
                  onChange={(e) => setCheckInTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Check-Out Time *</Label>
                <Input
                  type="time"
                  required
                  value={checkOutTime}
                  onChange={(e) => setCheckOutTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Break (mins)</Label>
                <Input
                  type="number"
                  min={0}
                  value={breakMinutes}
                  onChange={(e) => setBreakMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Late Grace Period (mins)</Label>
                <Input
                  type="number"
                  min={0}
                  value={maxLateInMinutes}
                  onChange={(e) => setMaxLateInMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Half-Day After Late (mins, 0=Off)</Label>
                <Input
                  type="number"
                  min={0}
                  value={halfDayAfterMinutes}
                  onChange={(e) => setHalfDayAfterMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Absent After Late (mins, 0=Off)</Label>
                <Input
                  type="number"
                  min={0}
                  value={absentAfterMinutes}
                  onChange={(e) => setAbsentAfterMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Required Daily Hours</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={requiredDailyHours}
                  onChange={(e) => setRequiredDailyHours(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>OT Threshold (mins)</Label>
                <Input
                  type="number"
                  min={0}
                  value={otThresholdMinutes}
                  onChange={(e) => setOtThresholdMinutes(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 col-span-2">
                <Label>Auto-Checkout Buffer (mins after shift end)</Label>
                <Input
                  type="number"
                  min={0}
                  value={autoCheckoutBufferMinutes}
                  onChange={(e) => setAutoCheckoutBufferMinutes(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isOvertimeEnabled}
                onChange={(e) => setIsOvertimeEnabled(e.target.checked)}
              />
              <span>Enable Overtime Calculation</span>
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Saving..." : "Save Policy"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
