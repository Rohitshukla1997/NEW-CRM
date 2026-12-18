"use client";

import React, { useCallback, useEffect, useState } from "react";
import { GitBranch, Plus, RefreshCw, Trash2, Zap } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Agent = { _id: string; fullName: string; email: string; department: string };
type Rule = {
  _id: string;
  name: string;
  description: string;
  mode: "DIRECT" | "ROUND_ROBIN" | "AUTOMATION";
  conditions: { channel?: string; priority?: string; category?: string; keyword?: string };
  targetTeam: string;
  agentPool: { userId: string; name: string; email: string }[];
  roundRobinIndex: number;
  autoSetPriority?: string;
  autoAddTag?: string;
  isActive: boolean;
  executionCount: number;
};

export default function HelpdeskAssignmentRulesPage() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [form, setForm] = useState({
    name: "",
    description: "",
    mode: "ROUND_ROBIN" as "DIRECT" | "ROUND_ROBIN" | "AUTOMATION",
    targetTeam: "Technical Support",
    channel: "",
    priority: "",
    category: "",
    keyword: "",
    autoSetPriority: "",
    autoAddTag: "",
    selectedAgentIds: [] as string[],
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/helpdesk/assignment-rules");
    const json = await res.json();
    if (res.ok) {
      setRules(json.rules || []);
      setAgents(json.agents || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const agentPool = agents
      .filter((a) => form.selectedAgentIds.includes(a._id))
      .map((a) => ({ userId: a._id, name: a.fullName, email: a.email }));

    const res = await fetch("/api/v1/helpdesk/assignment-rules", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: form.name,
        description: form.description,
        mode: form.mode,
        targetTeam: form.targetTeam,
        conditions: {
          channel: form.channel,
          priority: form.priority,
          category: form.category,
          keyword: form.keyword,
        },
        agentPool,
        autoSetPriority: form.autoSetPriority,
        autoAddTag: form.autoAddTag,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to create rule");
    toast.success("Assignment rule created");
    setForm({
      name: "",
      description: "",
      mode: "ROUND_ROBIN",
      targetTeam: "Technical Support",
      channel: "",
      priority: "",
      category: "",
      keyword: "",
      autoSetPriority: "",
      autoAddTag: "",
      selectedAgentIds: [],
    });
    load();
  };

  const toggleRule = async (r: Rule) => {
    await fetch("/api/v1/helpdesk/assignment-rules", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: r._id, isActive: !r.isActive }),
    });
    load();
  };

  const deleteRule = async (id: string) => {
    await fetch(`/api/v1/helpdesk/assignment-rules?id=${id}`, { method: "DELETE" });
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Assignment Rules & Automations</h1>
        <p className="text-xs text-slate-500">
          Automatic team routing, Round Robin load balancing across agents, and ticket automations.
        </p>
      </div>

      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <Zap className="h-4 w-4 text-slate-700" /> Create Assignment / Automation Rule
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <Input required placeholder="Rule Name (e.g. Tech Support Round Robin)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select
            value={form.mode}
            onChange={(e) => setForm({ ...form, mode: e.target.value as typeof form.mode })}
            className="h-9 border border-slate-200 rounded-md px-2 bg-white"
          >
            <option value="ROUND_ROBIN">Round Robin (Even Distribution)</option>
            <option value="DIRECT">Automatic Assignment (Direct Team/Agent)</option>
            <option value="AUTOMATION">Automation (Auto-Update Priority/Tag)</option>
          </select>
          <Input placeholder="Target Team (e.g. Technical Support)" value={form.targetTeam} onChange={(e) => setForm({ ...form, targetTeam: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          <select value={form.channel} onChange={(e) => setForm({ ...form, channel: e.target.value })} className="h-8 border border-slate-200 rounded px-2 bg-white">
            <option value="">Any Channel</option>
            <option value="EMAIL">EMAIL</option>
            <option value="PORTAL">PORTAL</option>
            <option value="PHONE">PHONE</option>
            <option value="MANUAL">MANUAL</option>
          </select>
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="h-8 border border-slate-200 rounded px-2 bg-white">
            <option value="">Any Priority</option>
            <option value="URGENT">URGENT</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <Input placeholder="Category match" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="h-8" />
          <Input placeholder="Keyword match" value={form.keyword} onChange={(e) => setForm({ ...form, keyword: e.target.value })} className="h-8" />
          <Input placeholder="Auto-add tag" value={form.autoAddTag} onChange={(e) => setForm({ ...form, autoAddTag: e.target.value })} className="h-8" />
        </div>
        <div>
          <div className="text-[11px] font-medium text-slate-600 mb-1">Select Agent Pool for Round Robin / Assignment:</div>
          <div className="flex flex-wrap gap-2">
            {agents.map((a) => {
              const checked = form.selectedAgentIds.includes(a._id);
              return (
                <label key={a._id} className={`px-2.5 py-1 rounded-full border cursor-pointer text-[11px] ${checked ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-700 border-slate-200"}`}>
                  <input
                    type="checkbox"
                    className="hidden"
                    checked={checked}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        selectedAgentIds: e.target.checked
                          ? [...prev.selectedAgentIds, a._id]
                          : prev.selectedAgentIds.filter((x) => x !== a._id),
                      }))
                    }
                  />
                  {a.fullName}
                </label>
              );
            })}
          </div>
        </div>
        <Button type="submit" size="sm">
          <Plus className="h-3.5 w-3.5 mr-1" /> Save Rule
        </Button>
      </form>

      <div className="space-y-2.5">
        {rules.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-lg p-8 text-center text-xs text-slate-400">
            No assignment rules configured yet. Add one above to automate ticket routing.
          </div>
        ) : (
          rules.map((r) => (
            <div key={r._id} className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  {r.mode === "ROUND_ROBIN" ? <RefreshCw className="h-3.5 w-3.5 text-indigo-600" /> : <GitBranch className="h-3.5 w-3.5 text-slate-600" />}
                  <span className="font-semibold text-sm text-slate-900">{r.name}</span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-medium">{r.mode}</span>
                  <span className="text-slate-500">→ {r.targetTeam}</span>
                </div>
                <div className="text-slate-500">
                  Pool ({r.agentPool?.length || 0}): {r.agentPool?.map((a) => a.name).join(", ") || "None"} · Executions: <strong>{r.executionCount}</strong>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => toggleRule(r)}
                  className={`px-2.5 py-1 rounded text-[11px] border ${r.isActive ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500"}`}
                >
                  {r.isActive ? "Active" : "Disabled"}
                </button>
                <button onClick={() => deleteRule(r._id)} className="text-red-500 hover:text-red-700">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
