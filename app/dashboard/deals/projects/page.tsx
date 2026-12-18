"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Clock, FolderKanban, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Project = { _id: string; code: string; name: string; customerName: string; budget: number; actualCost: number; billedAmount: number; progressPct: number; status: string };
type Timesheet = { _id: string; projectName: string; employeeName: string; taskTitle: string; hours: number; isBillable: boolean; hourlyRate: number; status: string };

export default function ErpProjectsPage() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [timesheets, setTimesheets] = useState<Timesheet[]>([]);
  const [pForm, setPForm] = useState({ name: "", customerName: "", budget: 150000, actualCost: 45000, billedAmount: 80000, progressPct: 40 });
  const [tForm, setTForm] = useState({ projectName: "", taskTitle: "", hours: 4, isBillable: true, hourlyRate: 1500 });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/projects");
    const json = await res.json();
    if (res.ok) {
      setProjects(json.projects || []);
      setTimesheets(json.timesheets || []);
      if (!tForm.projectName && json.projects?.length) {
        setTForm((p) => ({ ...p, projectName: json.projects[0].name }));
      }
    }
  }, [tForm.projectName]);

  useEffect(() => {
    load();
  }, [load]);

  const addProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pForm),
    });
    if (res.ok) {
      toast.success("Project created");
      setPForm({ name: "", customerName: "", budget: 150000, actualCost: 45000, billedAmount: 80000, progressPct: 40 });
      load();
    }
  };

  const addTimesheet = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "TIMESHEET", ...tForm }),
    });
    if (res.ok) {
      toast.success("Timesheet logged");
      setTForm((p) => ({ ...p, taskTitle: "", hours: 4 }));
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Projects, Timesheets & Costing</h1>
        <p className="text-xs text-slate-500">
          Project planning, milestones, billable vs non-billable timesheets, budgets vs actuals, and project profitability.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={addProject} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5"><FolderKanban className="h-4 w-4" /> New Project</div>
          <div className="grid grid-cols-2 gap-2">
            <Input required placeholder="Project Name *" value={pForm.name} onChange={(e) => setPForm({ ...pForm, name: e.target.value })} />
            <Input placeholder="Customer Name" value={pForm.customerName} onChange={(e) => setPForm({ ...pForm, customerName: e.target.value })} />
            <Input type="number" placeholder="Budget ₹" value={pForm.budget} onChange={(e) => setPForm({ ...pForm, budget: Number(e.target.value) })} />
            <Input type="number" placeholder="Actual Cost ₹" value={pForm.actualCost} onChange={(e) => setPForm({ ...pForm, actualCost: Number(e.target.value) })} />
          </div>
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Create Project</Button>
        </form>

        <form onSubmit={addTimesheet} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5"><Clock className="h-4 w-4" /> Log Timesheet</div>
          <div className="grid grid-cols-2 gap-2">
            <Input required placeholder="Project Name *" value={tForm.projectName} onChange={(e) => setTForm({ ...tForm, projectName: e.target.value })} />
            <Input required placeholder="Task Title *" value={tForm.taskTitle} onChange={(e) => setTForm({ ...tForm, taskTitle: e.target.value })} />
            <Input type="number" placeholder="Hours" value={tForm.hours} onChange={(e) => setTForm({ ...tForm, hours: Number(e.target.value) })} />
            <label className="flex items-center gap-2 px-2">
              <input type="checkbox" checked={tForm.isBillable} onChange={(e) => setTForm({ ...tForm, isBillable: e.target.checked })} /> Billable
            </label>
          </div>
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Log Hours</Button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900">Active Projects ({projects.length})</div>
          {projects.map((p) => {
            const margin = p.billedAmount - p.actualCost;
            return (
              <div key={p._id} className="p-3 border rounded-lg space-y-1.5">
                <div className="flex justify-between font-medium text-slate-900">
                  <span>{p.code} · {p.name} ({p.customerName || "Internal"})</span>
                  <span className="text-emerald-700">Margin: ₹{margin.toLocaleString()}</span>
                </div>
                <div className="text-slate-500">Budget: ₹{p.budget.toLocaleString()} · Actual: ₹{p.actualCost.toLocaleString()} · Billed: ₹{p.billedAmount.toLocaleString()}</div>
                <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                  <div className="h-full bg-slate-900" style={{ width: `${Math.min(100, p.progressPct)}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900">Timesheets ({timesheets.length})</div>
          {timesheets.map((t) => (
            <div key={t._id} className="p-2.5 border rounded flex justify-between">
              <div>
                <div className="font-medium text-slate-900">{t.taskTitle}</div>
                <div className="text-slate-500">{t.projectName} · {t.employeeName}</div>
              </div>
              <div className="text-right">
                <div className="font-semibold">{t.hours}h</div>
                <div className="text-[10px] text-slate-500">{t.isBillable ? `Billable (₹${t.hours * t.hourlyRate})` : "Non-billable"}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
