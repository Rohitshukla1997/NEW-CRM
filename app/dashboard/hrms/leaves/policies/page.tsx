"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Plus, ShieldCheck } from "lucide-react";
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

interface PolicyRow {
  _id: string;
  name: string;
  scopeLevel: string;
  organizationName?: string;
  leaveTypeCode: string;
  annualEntitlement: number;
  accrualFrequency: string;
  maxCarryForward: number;
  probationEligible: boolean;
  effectiveFrom: string;
  version: number;
  status: string;
}

export default function LeavePoliciesPage() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [scopeLevel, setScopeLevel] = useState<
    "TENANT_DEFAULT" | "ORGANIZATION" | "DEPARTMENT" | "EMPLOYEE"
  >("TENANT_DEFAULT");
  const [organizationName, setOrganizationName] = useState("");
  const [leaveTypeCode, setLeaveTypeCode] = useState("CL");
  const [annualEntitlement, setAnnualEntitlement] = useState("12");
  const [maxCarryForward, setMaxCarryForward] = useState("5");
  const [probationEligible, setProbationEligible] = useState(false);
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const { data, isLoading } = useQuery<{ policies: PolicyRow[] }>({
    queryKey: ["hrms-leave-policies"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/leaves/policies");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/leaves/policies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          scopeLevel,
          organizationName,
          leaveTypeCode,
          annualEntitlement: Number(annualEntitlement),
          maxCarryForward: Number(maxCarryForward),
          probationEligible,
          effectiveFrom,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to create policy");
      toast.success("Leave policy created and versioned");
      setIsOpen(false);
      setName("");
      queryClient.invalidateQueries({ queryKey: ["hrms-leave-policies"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Leave Policies & Versioning
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Resolution priority: Employee Override &gt; Department Policy &gt; Organisation Policy &gt; Tenant Default.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/hrms/leaves">
            <Button variant="outline" size="sm" className="h-9">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Back to Leaves
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setIsOpen(true)}
            className="h-9 bg-slate-900 text-white"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Create Policy
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Policy Name</th>
                <th className="px-4 py-3 text-left font-semibold">Priority Scope</th>
                <th className="px-4 py-3 text-left font-semibold">Type</th>
                <th className="px-4 py-3 text-right font-semibold">Entitlement</th>
                <th className="px-4 py-3 text-right font-semibold">Carry Fwd</th>
                <th className="px-4 py-3 text-left font-semibold">Effective</th>
                <th className="px-4 py-3 text-left font-semibold">Version</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    Loading policies...
                  </td>
                </tr>
              ) : (data?.policies ?? []).length === 0 ? (
                <tr>
                  <td colSpan={7} className="p-8 text-center text-slate-400">
                    No custom policies configured yet. Default entitlements apply.
                  </td>
                </tr>
              ) : (
                data?.policies.map((p) => (
                  <tr key={p._id}>
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {p.name}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className="text-[10px]">
                        {p.scopeLevel}
                      </Badge>
                      {p.organizationName && (
                        <span className="ml-1.5 text-slate-500">
                          ({p.organizationName})
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono">{p.leaveTypeCode}</td>
                    <td className="px-4 py-3 text-right font-mono">
                      {p.annualEntitlement}d
                    </td>
                    <td className="px-4 py-3 text-right font-mono">
                      {p.maxCarryForward}d
                    </td>
                    <td className="px-4 py-3 font-mono text-slate-600">
                      {p.effectiveFrom}
                    </td>
                    <td className="px-4 py-3 font-mono">v{p.version}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Create Leave Policy</DialogTitle>
            <DialogDescription>
              Every policy is effective-dated and immutably versioned.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Policy Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Standard Casual Leave 2026"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Scope Level</Label>
                <select
                  value={scopeLevel}
                  onChange={(e) =>
                    setScopeLevel(
                      e.target.value as
                        | "TENANT_DEFAULT"
                        | "ORGANIZATION"
                        | "DEPARTMENT"
                        | "EMPLOYEE"
                    )
                  }
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="TENANT_DEFAULT">Tenant Default</option>
                  <option value="ORGANIZATION">Organisation</option>
                  <option value="DEPARTMENT">Department</option>
                  <option value="EMPLOYEE">Employee Override</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Leave Type Code *</Label>
                <Input
                  required
                  value={leaveTypeCode}
                  onChange={(e) => setLeaveTypeCode(e.target.value.toUpperCase())}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Annual Entitlement (days)</Label>
                <Input
                  type="number"
                  min={0}
                  value={annualEntitlement}
                  onChange={(e) => setAnnualEntitlement(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Max Carry Forward</Label>
                <Input
                  type="number"
                  min={0}
                  value={maxCarryForward}
                  onChange={(e) => setMaxCarryForward(e.target.value)}
                />
              </div>
            </div>
            {scopeLevel === "ORGANIZATION" && (
              <div className="space-y-1.5">
                <Label>Organisation Name</Label>
                <Input
                  value={organizationName}
                  onChange={(e) => setOrganizationName(e.target.value)}
                  placeholder="Exact organisation name"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Effective From *</Label>
              <Input
                type="date"
                required
                value={effectiveFrom}
                onChange={(e) => setEffectiveFrom(e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={probationEligible}
                onChange={(e) => setProbationEligible(e.target.checked)}
              />
              <span>Eligible during Probation</span>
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
