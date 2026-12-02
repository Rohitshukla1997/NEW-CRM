"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { BookOpen, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface JournalItem {
  _id: string;
  journalNumber: string;
  description: string;
  debitAccount: string;
  creditAccount: string;
  amount: number;
  costCenter: string;
  postedAt: string;
}

export default function FinanceLedgerPage() {
  const queryClient = useQueryClient();
  const [description, setDescription] = useState("");
  const [debitAccount, setDebitAccount] = useState("1000 Cash & Bank");
  const [creditAccount, setCreditAccount] = useState("4000 Sales Revenue");
  const [amount, setAmount] = useState("15000");

  const { data } = useQuery({
    queryKey: ["finance-journals"],
    queryFn: async () => {
      const res = await fetch("/api/v1/finance");
      if (!res.ok) throw new Error("Failed to load ledger");
      return (await res.json()) as {
        data: JournalItem[];
        meta: { totalPosted: number };
      };
    },
  });

  const handlePostJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/finance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        description,
        debitAccount,
        creditAccount,
        amount: Number(amount) || 0,
        costCenter: "Mumbai HQ",
      }),
    });
    if (!res.ok) {
      toast.error("Failed to post journal");
      return;
    }
    toast.success("Double-entry journal posted");
    setDescription("");
    await queryClient.invalidateQueries({ queryKey: ["finance-journals"] });
  };

  const journals = data?.data ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#2874f0]" />
            General Ledger &amp; Double-Entry Journals
          </h1>
          <p className="text-sm text-slate-500">
            Balanced Debit/Credit journal postings across cost centers.
          </p>
        </div>
        <span className="font-mono text-sm font-bold text-slate-800">
          Posted Volume: ${(data?.meta?.totalPosted ?? 0).toLocaleString("en-US")}
        </span>
      </div>

      <form
        onSubmit={handlePostJournal}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Description</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. Receipt from Skyline"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Debit Account</Label>
          <Input
            value={debitAccount}
            onChange={(e) => setDebitAccount(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Credit Account</Label>
          <Input
            value={creditAccount}
            onChange={(e) => setCreditAccount(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Amount</Label>
          <Input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </div>
        <Button
          type="submit"
          className="bg-[#1e2330] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Post Journal
        </Button>
      </form>

      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
              <th className="py-2 font-semibold">Journal #</th>
              <th className="py-2 font-semibold">Description</th>
              <th className="py-2 font-semibold">Debit</th>
              <th className="py-2 font-semibold">Credit</th>
              <th className="py-2 font-semibold text-right">Amount</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {journals.map((j) => (
              <tr key={j._id}>
                <td className="py-2 font-mono font-bold text-slate-700">
                  {j.journalNumber}
                </td>
                <td className="py-2 font-semibold text-slate-900">
                  {j.description}
                </td>
                <td className="py-2 font-mono text-emerald-700">
                  {j.debitAccount}
                </td>
                <td className="py-2 font-mono text-blue-700">
                  {j.creditAccount}
                </td>
                <td className="py-2 font-mono text-right font-bold text-slate-900">
                  ${j.amount.toLocaleString("en-US")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
