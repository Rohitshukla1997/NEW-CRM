"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Truck, Wallet, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface PoItem {
  _id: string;
  poNumber: string;
  vendorName: string;
  itemSummary: string;
  amount: number;
  status: string;
}

interface ExpenseItem {
  _id: string;
  claimNumber: string;
  employeeName: string;
  category: string;
  amount: number;
  status: string;
}

export default function ProcurementAndExpensesPage() {
  const queryClient = useQueryClient();
  const [vendorName, setVendorName] = useState("");
  const [itemSummary, setItemSummary] = useState("");
  const [poAmount, setPoAmount] = useState("25000");

  const [expAmount, setExpAmount] = useState("1200");
  const [expNotes, setExpNotes] = useState("");

  const { data: poData } = useQuery({
    queryKey: ["procurement-pos"],
    queryFn: async () => {
      const res = await fetch("/api/v1/procurement");
      if (!res.ok) throw new Error("Failed to load POs");
      return (await res.json()) as { data: PoItem[] };
    },
  });

  const { data: expData } = useQuery({
    queryKey: ["expense-claims"],
    queryFn: async () => {
      const res = await fetch("/api/v1/expenses");
      if (!res.ok) throw new Error("Failed to load expenses");
      return (await res.json()) as { data: ExpenseItem[] };
    },
  });

  const handleCreatePo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/procurement", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        vendorName,
        itemSummary,
        amount: Number(poAmount) || 0,
      }),
    });
    if (!res.ok) return;
    toast.success("Purchase Order issued");
    setVendorName("");
    setItemSummary("");
    await queryClient.invalidateQueries({ queryKey: ["procurement-pos"] });
  };

  const handleMatchPo = async (id: string) => {
    const res = await fetch("/api/v1/procurement", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "THREE_WAY_MATCHED" }),
    });
    if (!res.ok) return;
    toast.success("3-Way Match completed");
    await queryClient.invalidateQueries({ queryKey: ["procurement-pos"] });
  };

  const handleSubmitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "TRAVEL",
        amount: Number(expAmount) || 0,
        notes: expNotes,
      }),
    });
    if (!res.ok) return;
    toast.success("Expense claim submitted");
    setExpNotes("");
    await queryClient.invalidateQueries({ queryKey: ["expense-claims"] });
  };

  const handleApproveExpense = async (id: string) => {
    const res = await fetch("/api/v1/expenses", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "APPROVED" }),
    });
    const payload = (await res.json()) as { reason?: string; error?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Approval blocked");
      return;
    }
    toast.success("Expense approved");
    await queryClient.invalidateQueries({ queryKey: ["expense-claims"] });
  };

  const pos = poData?.data ?? [];
  const expenses = expData?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Truck className="h-5 w-5 text-[#2874f0]" />
          Procurement &amp; Expenses
        </h1>
        <p className="text-sm text-slate-500">
          Purchase Orders with 3-Way Match and Employee/Branch Expense claims
          enforced by Maker-Checker.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Procurement POs */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Purchase Orders ({pos.length})
          </h2>
          <form onSubmit={handleCreatePo} className="grid grid-cols-2 gap-2">
            <Input
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="Vendor name"
              required
            />
            <Input
              value={itemSummary}
              onChange={(e) => setItemSummary(e.target.value)}
              placeholder="Items (e.g. 50 GPS units)"
              required
            />
            <Input
              type="number"
              min={1}
              value={poAmount}
              onChange={(e) => setPoAmount(e.target.value)}
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Issue PO
            </Button>
          </form>
          <div className="space-y-2">
            {pos.map((po) => (
              <div
                key={po._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500 mr-1.5">
                      {po.poNumber}
                    </span>
                    {po.vendorName}
                  </p>
                  <p className="text-slate-500">
                    {po.itemSummary} &middot; ${po.amount.toLocaleString("en-US")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{po.status}</Badge>
                  {po.status === "PO_ISSUED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleMatchPo(po._id)}
                      className="h-6 px-2 text-[11px]"
                    >
                      3-Way Match
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Expenses */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-amber-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Expense Claims ({expenses.length})
            </h2>
          </div>
          <form
            onSubmit={handleSubmitExpense}
            className="grid grid-cols-3 gap-2 items-end"
          >
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Amount</Label>
              <Input
                type="number"
                min={1}
                value={expAmount}
                onChange={(e) => setExpAmount(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Notes</Label>
              <Input
                value={expNotes}
                onChange={(e) => setExpNotes(e.target.value)}
                placeholder="Travel / fuel"
              />
            </div>
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              Submit Claim
            </Button>
          </form>
          <div className="space-y-2">
            {expenses.map((ex) => (
              <div
                key={ex._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500 mr-1.5">
                      {ex.claimNumber}
                    </span>
                    {ex.employeeName}
                  </p>
                  <p className="text-slate-500">
                    {ex.category} &middot; ${ex.amount.toLocaleString("en-US")}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{ex.status}</Badge>
                  {ex.status === "PENDING" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleApproveExpense(ex._id)}
                      className="h-6 px-2 text-[11px]"
                    >
                      Approve
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
