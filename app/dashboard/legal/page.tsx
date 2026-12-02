"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Scale, Workflow, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";

interface ContractItem {
  _id: string;
  contractNumber: string;
  title: string;
  counterparty: string;
  contractType: string;
  expiresAt: string;
  status: string;
}

interface WorkflowItem {
  _id: string;
  name: string;
  triggerEvent: string;
  actionSummary: string;
  isActive: boolean;
}

export default function LegalAndWorkflowsPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [counterparty, setCounterparty] = useState("");
  const [wfName, setWfName] = useState("");
  const [triggerEvent, setTriggerEvent] = useState("lead.created");

  const { data } = useQuery({
    queryKey: ["legal-workflows"],
    queryFn: async () => {
      const res = await fetch("/api/v1/legal");
      if (!res.ok) throw new Error("Failed to load legal & workflows");
      return (await res.json()) as {
        data: { contracts: ContractItem[]; workflows: WorkflowItem[] };
      };
    },
  });

  const handleAddContract = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "contract",
        title,
        counterparty,
        contractType: "MSA",
        expiresAt: "2027-12-31",
      }),
    });
    if (!res.ok) return;
    toast.success("Contract registered");
    setTitle("");
    setCounterparty("");
    await queryClient.invalidateQueries({ queryKey: ["legal-workflows"] });
  };

  const handleAddWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/legal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "workflow",
        name: wfName,
        triggerEvent,
        actionSummary: "Assign owner + start 4-hr SLA timer",
      }),
    });
    if (!res.ok) return;
    toast.success("Automation workflow saved");
    setWfName("");
    await queryClient.invalidateQueries({ queryKey: ["legal-workflows"] });
  };

  const contracts = data?.data?.contracts ?? [];
  const workflows = data?.data?.workflows ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Scale className="h-5 w-5 text-[#2874f0]" />
          Legal, Compliance &amp; Automation Workflows
        </h1>
        <p className="text-sm text-slate-500">
          Contract/NDA lifecycle register and no-code event automation rules.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Contracts &amp; NDAs ({contracts.length})
          </h2>
          <form onSubmit={handleAddContract} className="grid grid-cols-3 gap-2">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contract title"
              required
            />
            <Input
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              placeholder="Counterparty"
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              <Plus className="mr-1 h-3.5 w-3.5" />
              Add Contract
            </Button>
          </form>
          <div className="space-y-2">
            {contracts.map((c) => (
              <div
                key={c._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">
                    <span className="font-mono text-slate-500 mr-1.5">
                      {c.contractNumber}
                    </span>
                    {c.title}
                  </p>
                  <p className="text-slate-500">
                    {c.counterparty} &middot; Expires {c.expiresAt}
                  </p>
                </div>
                <Badge variant="outline">{c.status}</Badge>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Workflow className="h-4 w-4 text-purple-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Automation Workflows ({workflows.length})
            </h2>
          </div>
          <form onSubmit={handleAddWorkflow} className="grid grid-cols-3 gap-2">
            <Input
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              placeholder="Workflow name"
              required
            />
            <Input
              value={triggerEvent}
              onChange={(e) => setTriggerEvent(e.target.value)}
              placeholder="Trigger event"
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] text-white text-xs font-semibold"
            >
              Save Workflow
            </Button>
          </form>
          <div className="space-y-2">
            {workflows.map((w) => (
              <div
                key={w._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-slate-900">{w.name}</p>
                  <p className="font-mono text-slate-500">
                    {w.triggerEvent} &rarr; {w.actionSummary}
                  </p>
                </div>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-700">
                  ACTIVE
                </Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
