"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  CheckCircle2,
  FileText,
  IndianRupee,
  Lock,
  Pencil,
  Play,
  Send,
  Settings,
} from "lucide-react";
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
import type { SessionUser } from "@/types/auth.types";

interface PayrollTrackRow {
  _id: string;
  employeeId: string;
  fullName: string;
  designation: string;
  payPeriod: string;
  payableDays: number;
  effectiveWorkingDays: number;
  lateDays: number;
  overtimeMinutes: number;
  basicPayPaise: number;
  hraPaise: number;
  overtimePayPaise: number;
  bonusOverridePaise: number;
  totalEarningsPaise: number;
  pfDeductionPaise: number;
  lateDeductionPaise: number;
  penaltyOverridePaise: number;
  totalDeductionsPaise: number;
  netPayPaise: number;
  status: "DRAFT" | "PENDING_APPROVAL" | "APPROVED" | "DISBURSED";
  version: number;
  createdBy: string;
}

interface StructureOption {
  _id: string;
  name: string;
  code: string;
}

const TRACK_BADGE: Record<string, string> = {
  DRAFT: "border-slate-200 bg-slate-100 text-slate-700",
  PENDING_APPROVAL: "border-amber-200 bg-amber-50 text-amber-700",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  DISBURSED: "border-slate-900 bg-slate-900 text-white",
};

const toINR = (paise: number) =>
  `₹${Math.round(paise / 100).toLocaleString("en-IN")}`;

export default function PayrollTrackerV2Page() {
  const queryClient = useQueryClient();
  const [payPeriod, setPayPeriod] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [isGenerateOpen, setIsGenerateOpen] = useState(false);
  const [overrideTarget, setOverrideTarget] = useState<PayrollTrackRow | null>(
    null
  );
  const [submitting, setSubmitting] = useState(false);

  // Generate form
  const [genScope, setGenScope] = useState<"TENANT" | "ORGANIZATION" | "DEPARTMENT">("TENANT");
  const [genStructId, setGenStructId] = useState("");

  // Override form
  const [bonusRupees, setBonusRupees] = useState("0");
  const [penaltyRupees, setPenaltyRupees] = useState("0");
  const [overrideReason, setOverrideReason] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const actor = meData?.user;

  const { data: tracksRes, isLoading, error } = useQuery<{
    tracks: PayrollTrackRow[];
  }>({
    queryKey: ["hrms-payroll-v2", payPeriod, statusFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({ payPeriod, status: statusFilter });
      const res = await fetch(`/api/v1/hrms/payroll/tracker?${qs.toString()}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? "Failed to load payroll tracker");
      }
      return res.json();
    },
  });

  const { data: structRes } = useQuery<{ structures: StructureOption[] }>({
    queryKey: ["hrms-salary-structures"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/payroll/structures");
      if (!res.ok) return { structures: [] };
      return res.json();
    },
  });

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/payroll/tracker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          payPeriod,
          scopeType: genScope,
          salaryStructureId: genStructId || null,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Generation failed");
      toast.success(
        `Generated ${body.generatedCount} payroll tracks (${body.skipped?.length ?? 0} skipped)`
      );
      setIsGenerateOpen(false);
      queryClient.invalidateQueries({ queryKey: ["hrms-payroll-v2"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOverride = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideTarget) return;
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/v1/hrms/payroll/tracker/${overrideTarget._id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            version: overrideTarget.version,
            bonusOverrideRupees: Number(bonusRupees) || 0,
            penaltyOverrideRupees: Number(penaltyRupees) || 0,
            reason: overrideReason,
          }),
        }
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Override failed");
      toast.success("Payroll override applied & audited");
      setOverrideTarget(null);
      setOverrideReason("");
      queryClient.invalidateQueries({ queryKey: ["hrms-payroll-v2"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Override failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTransition = async (
    row: PayrollTrackRow,
    action: "SUBMIT" | "APPROVE" | "DISBURSE"
  ) => {
    try {
      const res = await fetch(`/api/v1/hrms/payroll/tracker/${row._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ version: row.version, action }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Transition blocked");
      toast.success(
        action === "DISBURSE"
          ? "Disbursed, attendance locked & payslip generated"
          : `Moved to ${body.track?.status}`
      );
      queryClient.invalidateQueries({ queryKey: ["hrms-payroll-v2"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Blocked");
    }
  };

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 text-sm">
        {(error as Error).message}
      </div>
    );
  }

  const tracks = tracksRes?.tracks ?? [];
  const totalNetPaise = tracks.reduce((s, t) => s + t.netPayPaise, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <IndianRupee className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Payroll Tracker V2 ({payPeriod})
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Reads Monthly Attendance Tracker, pro-rates CTC by payable days (paise precision), supports optimistic-locked overrides, and locks attendance on disbursement.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/hrms/payroll/structures">
            <Button variant="outline" size="sm" className="h-9">
              <Settings className="h-3.5 w-3.5 mr-1.5" />
              Salary Structure V2
            </Button>
          </Link>
          <Link href="/dashboard/hrms/payroll/payslips">
            <Button variant="outline" size="sm" className="h-9">
              <FileText className="h-3.5 w-3.5 mr-1.5" />
              Payslips
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setIsGenerateOpen(true)}
            className="h-9 bg-slate-900 text-white"
          >
            <Play className="h-3.5 w-3.5 mr-1.5" />
            Generate from Attendance
          </Button>
        </div>
      </div>

      {/* Filters & Total Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Input
            type="month"
            value={payPeriod}
            onChange={(e) => setPayPeriod(e.target.value)}
            className="w-40 h-9 text-xs"
          />
          {["ALL", "DRAFT", "PENDING_APPROVAL", "APPROVED", "DISBURSED"].map(
            (st) => (
              <Button
                key={st}
                size="sm"
                variant={statusFilter === st ? "default" : "outline"}
                onClick={() => setStatusFilter(st)}
                className={
                  statusFilter === st ? "bg-slate-900 text-white h-8" : "h-8 text-xs"
                }
              >
                {st}
              </Button>
            )
          )}
        </div>
        <div className="text-right">
          <span className="text-[11px] text-slate-500 block">Total Net Payout</span>
          <span className="text-base font-bold font-mono text-slate-900">
            {toINR(totalNetPaise)}
          </span>
        </div>
      </div>

      {/* Tracks Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Employee</th>
                <th className="px-4 py-3 text-right font-semibold">Payable / Eff.</th>
                <th className="px-4 py-3 text-right font-semibold">Gross + OT</th>
                <th className="px-4 py-3 text-right font-semibold">Deductions</th>
                <th className="px-4 py-3 text-right font-semibold">Net Payout</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Loading payroll tracks...
                  </td>
                </tr>
              ) : tracks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No payroll tracks for {payPeriod}. Generate Monthly Attendance Trackers first, then click &ldquo;Generate from Attendance&rdquo;.
                  </td>
                </tr>
              ) : (
                tracks.map((t) => {
                  const isCreator = actor?.id === t.createdBy;
                  return (
                    <tr key={t._id}>
                      <td className="px-4 py-3">
                        <span className="font-semibold text-slate-900">
                          {t.fullName}
                        </span>{" "}
                        <span className="font-mono text-[11px] text-slate-400">
                          {t.employeeId}
                        </span>
                        <p className="text-[11px] text-slate-500">
                          {t.designation}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {t.payableDays} / {t.effectiveWorkingDays}d
                        {t.overtimeMinutes > 0 && (
                          <span className="block text-[10px] text-slate-500">
                            OT: {(t.overtimeMinutes / 60).toFixed(1)}h
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono">
                        {toINR(t.totalEarningsPaise)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-slate-600">
                        {toINR(t.totalDeductionsPaise)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {toINR(t.netPayPaise)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            TRACK_BADGE[t.status] ?? TRACK_BADGE.DRAFT
                          }`}
                        >
                          {t.status} · v{t.version}
                        </Badge>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center gap-1.5">
                          {t.status === "DRAFT" && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => {
                                  setOverrideTarget(t);
                                  setBonusRupees(
                                    String(Math.round(t.bonusOverridePaise / 100))
                                  );
                                  setPenaltyRupees(
                                    String(Math.round(t.penaltyOverridePaise / 100))
                                  );
                                }}
                              >
                                <Pencil className="h-3 w-3 mr-1" />
                                Override
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-[11px]"
                                onClick={() => handleTransition(t, "SUBMIT")}
                              >
                                <Send className="h-3 w-3 mr-1" />
                                Submit
                              </Button>
                            </>
                          )}
                          {t.status === "PENDING_APPROVAL" && !isCreator && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] text-emerald-700 border-emerald-200"
                              onClick={() => handleTransition(t, "APPROVE")}
                            >
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Approve
                            </Button>
                          )}
                          {t.status === "APPROVED" && !isCreator && (
                            <Button
                              size="sm"
                              className="h-7 text-[11px] bg-slate-900 text-white"
                              onClick={() => handleTransition(t, "DISBURSE")}
                            >
                              <Lock className="h-3 w-3 mr-1" />
                              Disburse
                            </Button>
                          )}
                          {t.status === "DISBURSED" && (
                            <span className="text-[11px] text-slate-400">
                              Locked
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Generate from Attendance Dialog */}
      <Dialog open={isGenerateOpen} onOpenChange={setIsGenerateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Generate Payroll V2 ({payPeriod})</DialogTitle>
            <DialogDescription>
              Requires Monthly Attendance Trackers for {payPeriod}. DRAFT trackers are auto-finalized.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGenerate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Scope</Label>
              <select
                value={genScope}
                onChange={(e) =>
                  setGenScope(
                    e.target.value as "TENANT" | "ORGANIZATION" | "DEPARTMENT"
                  )
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="TENANT">All Active Employees</option>
                <option value="ORGANIZATION">Organisation</option>
                <option value="DEPARTMENT">Department</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Salary Structure Policy V2</Label>
              <select
                value={genStructId}
                onChange={(e) => setGenStructId(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="">
                  Default V2 Policy (50% Basic, 20% HRA, 12% PF, ₹200 PT, 1.5x OT)
                </option>
                {(structRes?.structures ?? []).map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsGenerateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Generating..." : "Generate Payroll"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Optimistic-Locked Override Dialog */}
      <Dialog
        open={!!overrideTarget}
        onOpenChange={(open) => !open && setOverrideTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Payroll Override — {overrideTarget?.fullName} (v
              {overrideTarget?.version})
            </DialogTitle>
            <DialogDescription>
              Audited adjustment protected by optimistic version lock.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleOverride} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Bonus Override (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={bonusRupees}
                  onChange={(e) => setBonusRupees(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Penalty Override (INR)</Label>
                <Input
                  type="number"
                  min={0}
                  value={penaltyRupees}
                  onChange={(e) => setPenaltyRupees(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Mandatory Audit Reason *</Label>
              <Input
                required
                value={overrideReason}
                onChange={(e) => setOverrideReason(e.target.value)}
                placeholder="Reason for adjustment..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setOverrideTarget(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Saving..." : "Apply Override"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
