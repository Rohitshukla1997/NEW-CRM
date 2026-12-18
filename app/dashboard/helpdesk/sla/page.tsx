"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Clock, Plus, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatSlaCountdown, PRIORITY_BADGE, STATUS_BADGE } from "@/lib/helpdesk/ui";

type SlaPolicy = {
  _id: string;
  name: string;
  description: string;
  priority: string;
  category: string;
  firstResponseMinutes: number;
  resolutionMinutes: number;
  businessHoursOnly: boolean;
  isDefault: boolean;
  isActive: boolean;
};

type ActiveTicket = {
  _id: string;
  ticketNumber: string;
  subject: string;
  customerName: string;
  priority: string;
  status: string;
  assignedToName: string;
  slaPolicyName: string;
  firstResponseDueAt?: string | null;
  resolutionDueAt?: string | null;
  firstRespondedAt?: string | null;
  slaBreached: boolean;
};

export default function HelpdeskSlaPage() {
  const [policies, setPolicies] = useState<SlaPolicy[]>([]);
  const [tickets, setTickets] = useState<ActiveTicket[]>([]);
  const [form, setForm] = useState({
    name: "",
    description: "",
    priority: "HIGH",
    category: "ALL",
    firstResponseMinutes: 25,
    resolutionMinutes: 180,
    businessHoursOnly: true,
    isDefault: false,
  });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/helpdesk/sla");
    const json = await res.json();
    if (res.ok) {
      setPolicies(json.policies || []);
      setTickets(json.activeTickets || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/helpdesk/sla", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to create SLA policy");
    toast.success("SLA Policy created");
    setForm({
      name: "",
      description: "",
      priority: "HIGH",
      category: "ALL",
      firstResponseMinutes: 25,
      resolutionMinutes: 180,
      businessHoursOnly: true,
      isDefault: false,
    });
    load();
  };

  const toggleActive = async (p: SlaPolicy) => {
    await fetch("/api/v1/helpdesk/sla", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: p._id, isActive: !p.isActive }),
    });
    load();
  };

  const removePolicy = async (id: string) => {
    await fetch(`/api/v1/helpdesk/sla?id=${id}`, { method: "DELETE" });
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Service Level Agreements (SLA)</h1>
        <p className="text-xs text-slate-500">
          Track first response & resolution timers and highlight tickets requiring immediate attention.
        </p>
      </div>

      {/* Live Attention Queue */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <AlertTriangle className="h-4 w-4 text-amber-600" /> Live SLA Attention Queue ({tickets.length})
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-left text-slate-500">
                <th className="py-2 pr-3">Ticket</th>
                <th className="py-2 pr-3">Subject</th>
                <th className="py-2 pr-3">Priority</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">First Response</th>
                <th className="py-2 pr-3">Resolution</th>
                <th className="py-2">Agent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tickets.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-400">No active tickets in SLA queue.</td>
                </tr>
              ) : (
                tickets.map((t) => {
                  const fr = t.firstRespondedAt
                    ? { text: "Responded", overdue: false, urgent: false }
                    : formatSlaCountdown(t.firstResponseDueAt, "Respond in");
                  const res = formatSlaCountdown(t.resolutionDueAt, "Resolve in");
                  return (
                    <tr key={t._id} className={fr.overdue || res.overdue ? "bg-red-50/40" : ""}>
                      <td className="py-2 pr-3 font-mono">{t.ticketNumber}</td>
                      <td className="py-2 pr-3 font-medium text-slate-900 max-w-[220px] truncate">{t.subject}</td>
                      <td className="py-2 pr-3">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${PRIORITY_BADGE[t.priority] || ""}`}>{t.priority}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`px-1.5 py-0.5 rounded border text-[10px] ${STATUS_BADGE[t.status] || ""}`}>{t.status}</span>
                      </td>
                      <td className={`py-2 pr-3 ${fr.overdue ? "text-red-600 font-semibold" : fr.urgent ? "text-amber-600 font-medium" : "text-slate-600"}`}>
                        <Clock className="h-3 w-3 inline mr-1" />{fr.text}
                      </td>
                      <td className={`py-2 pr-3 ${res.overdue ? "text-red-600 font-semibold" : res.urgent ? "text-amber-600 font-medium" : "text-slate-600"}`}>
                        {res.text}
                      </td>
                      <td className="py-2 text-slate-600">{t.assignedToName}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create SLA Policy */}
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
        <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-slate-700" /> Configure SLA Policy
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <Input required placeholder="Policy Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <select
            value={form.priority}
            onChange={(e) => setForm({ ...form, priority: e.target.value })}
            className="h-9 border border-slate-200 rounded-md px-2 bg-white"
          >
            <option value="URGENT">URGENT</option>
            <option value="HIGH">HIGH</option>
            <option value="MEDIUM">MEDIUM</option>
            <option value="LOW">LOW</option>
          </select>
          <Input placeholder="Category (or ALL)" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <Input
            type="number"
            min={1}
            placeholder="First Resp (min)"
            value={form.firstResponseMinutes}
            onChange={(e) => setForm({ ...form, firstResponseMinutes: Number(e.target.value) })}
          />
          <Input
            type="number"
            min={5}
            placeholder="Resolve (min)"
            value={form.resolutionMinutes}
            onChange={(e) => setForm({ ...form, resolutionMinutes: Number(e.target.value) })}
          />
          <Button type="submit" size="sm">
            <Plus className="h-3.5 w-3.5 mr-1" /> Add SLA
          </Button>
        </div>
      </form>

      {/* Existing Policies */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {policies.map((p) => (
          <div key={p._id} className="bg-white border border-slate-200 rounded-lg p-4 flex items-start justify-between gap-3 text-xs">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold text-slate-900 text-sm">{p.name}</span>
                <span className={`px-1.5 py-0.5 rounded border text-[10px] ${PRIORITY_BADGE[p.priority] || ""}`}>{p.priority}</span>
                {p.isDefault && <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">Default</span>}
              </div>
              <p className="text-slate-500 mt-1">{p.description || `Category: ${p.category}`}</p>
              <div className="mt-2 flex gap-4 text-slate-700">
                <span>First Response: <strong>{p.firstResponseMinutes}m</strong></span>
                <span>Resolution: <strong>{p.resolutionMinutes >= 60 ? `${(p.resolutionMinutes / 60).toFixed(1)}h` : `${p.resolutionMinutes}m`}</strong></span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => toggleActive(p)}
                className={`px-2 py-1 rounded text-[11px] border ${p.isActive ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-500"}`}
              >
                {p.isActive ? "Active" : "Paused"}
              </button>
              <button onClick={() => removePolicy(p._id)} className="text-red-500 hover:text-red-700">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
