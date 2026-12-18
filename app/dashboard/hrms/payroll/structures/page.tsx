"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Layers, Plus } from "lucide-react";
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

interface StructureV2Row {
  _id: string;
  name: string;
  code: string;
  effectiveFrom: string;
  basicPercentageOfCTC: number;
  hraPercentageOfBasic: number;
  specialAllowanceAmount: number;
  conveyanceAllowance: number;
  medicalAllowance: number;
  pfEmployeePercentage: number;
  esiEnabled: boolean;
  esiEmployeePercentage: number;
  professionalTaxMonthly: number;
  tdsPercentage: number;
  lateArrivalDeductionPercentage: number;
  overtimeRateMultiplier: number;
  isActive: boolean;
}

export default function SalaryStructuresV2Page() {
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [effectiveFrom, setEffectiveFrom] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [basicPct, setBasicPct] = useState("50");
  const [hraPct, setHraPct] = useState("20");
  const [specialAmt, setSpecialAmt] = useState("0");
  const [pfPct, setPfPct] = useState("12");
  const [esiEnabled, setEsiEnabled] = useState(false);
  const [esiPct, setEsiPct] = useState("0.75");
  const [ptMonthly, setPtMonthly] = useState("200");
  const [latePct, setLatePct] = useState("0");
  const [otMultiplier, setOtMultiplier] = useState("1.5");

  const { data, isLoading } = useQuery<{ structures: StructureV2Row[] }>({
    queryKey: ["hrms-salary-structures"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/payroll/structures");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/payroll/structures", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          code,
          effectiveFrom,
          basicPercentageOfCTC: Number(basicPct),
          hraPercentageOfBasic: Number(hraPct),
          specialAllowanceAmount: Number(specialAmt),
          pfEmployeePercentage: Number(pfPct),
          esiEnabled,
          esiEmployeePercentage: Number(esiPct),
          professionalTaxMonthly: Number(ptMonthly),
          lateArrivalDeductionPercentage: Number(latePct),
          overtimeRateMultiplier: Number(otMultiplier),
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success("Salary Structure V2 saved");
      setIsOpen(false);
      setName("");
      setCode("");
      queryClient.invalidateQueries({ queryKey: ["hrms-salary-structures"] });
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
            <Layers className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Salary Structure Policy V2
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Configure CTC breakdown, statutory deductions (PF, ESI, PT), late arrival penalty %, and overtime multiplier.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/hrms/payroll">
            <Button variant="outline" size="sm" className="h-9">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Back to Payroll V2
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setIsOpen(true)}
            className="h-9 bg-slate-900 text-white"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New V2 Structure
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {isLoading ? (
          <p className="text-xs text-slate-400">Loading structures...</p>
        ) : (data?.structures ?? []).length === 0 ? (
          <div className="col-span-full rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-400">
            No custom V2 salary structures yet. Default V2 policy (50% Basic, 20% HRA, 12% PF, ₹200 PT, 1.5× OT) applies.
          </div>
        ) : (
          data?.structures.map((s) => (
            <div
              key={s._id}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-sm text-slate-900">
                    {s.name}
                  </h3>
                  <p className="font-mono text-[11px] text-slate-500">
                    {s.code} · Effective {s.effectiveFrom}
                  </p>
                </div>
                <Badge variant="outline" className="text-[10px]">
                  {s.isActive ? "ACTIVE" : "INACTIVE"}
                </Badge>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                <span>Basic: {s.basicPercentageOfCTC}% of CTC</span>
                <span>HRA: {s.hraPercentageOfBasic}% of Basic</span>
                <span>PF: {s.pfEmployeePercentage}% of Basic</span>
                <span>
                  ESI: {s.esiEnabled ? `${s.esiEmployeePercentage}%` : "Disabled"}
                </span>
                <span>Prof. Tax: ₹{s.professionalTaxMonthly}/mo</span>
                <span>OT Multiplier: {s.overtimeRateMultiplier}×</span>
                <span>Late Penalty: {s.lateArrivalDeductionPercentage}% / day</span>
              </div>
            </div>
          ))
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Create Salary Structure Policy V2</DialogTitle>
            <DialogDescription>
              Pro-rated automatically by Payable Days / Effective Working Days.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label>Name *</Label>
                <Input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Standard V2"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Code *</Label>
                <Input
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="STD-V2"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Effective From *</Label>
                <Input
                  type="date"
                  required
                  value={effectiveFrom}
                  onChange={(e) => setEffectiveFrom(e.target.value)}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Basic % of CTC</Label>
                <Input
                  type="number"
                  value={basicPct}
                  onChange={(e) => setBasicPct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>HRA % of Basic</Label>
                <Input
                  type="number"
                  value={hraPct}
                  onChange={(e) => setHraPct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Special Allowance (₹/mo)</Label>
                <Input
                  type="number"
                  value={specialAmt}
                  onChange={(e) => setSpecialAmt(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>PF Employee %</Label>
                <Input
                  type="number"
                  value={pfPct}
                  onChange={(e) => setPfPct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Professional Tax (₹/mo)</Label>
                <Input
                  type="number"
                  value={ptMonthly}
                  onChange={(e) => setPtMonthly(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Late Penalty % / day</Label>
                <Input
                  type="number"
                  value={latePct}
                  onChange={(e) => setLatePct(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>OT Multiplier</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={otMultiplier}
                  onChange={(e) => setOtMultiplier(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>ESI %</Label>
                <Input
                  type="number"
                  step="0.05"
                  disabled={!esiEnabled}
                  value={esiPct}
                  onChange={(e) => setEsiPct(e.target.value)}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={esiEnabled}
                onChange={(e) => setEsiEnabled(e.target.checked)}
              />
              <span>Enable ESI Deduction</span>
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
                {submitting ? "Saving..." : "Save Policy V2"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
