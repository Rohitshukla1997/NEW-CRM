"use client";

import React, { useCallback, useEffect, useState } from "react";
import { GitCommitHorizontal, Plus, Shield, Sliders, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ConfigData = {
  supportEmail: string;
  emailToTicketEnabled: boolean;
  customFields: { key: string; label: string; type: "text" | "number" | "select" | "date"; options?: string[] }[];
  fieldDependencies: { parentField: string; parentValue: string; childField: string; allowedOptions: string[] }[];
  tags: { name: string; color: string }[];
  customViews: { id: string; name: string; filters: Record<string, string>; createdByName: string }[];
  permissions: { roleLevel: number; roleLabel: string; canViewAll: boolean; canReply: boolean; canDelete: boolean; canManageSla: boolean; canManageRules: boolean; canManageSettings: boolean }[];
  workflows: { fromStatus: string; toStatus: string; allowedMinLevel: number; requireComment: boolean }[];
};

export default function HelpdeskCustomizationPage() {
  const [config, setConfig] = useState<ConfigData | null>(null);
  const [newField, setNewField] = useState({ key: "", label: "", type: "text" as "text" | "number" | "select" | "date", options: "" });
  const [newDep, setNewDep] = useState({ parentField: "moduleArea", parentValue: "", childField: "issueType", allowedOptions: "" });
  const [newTag, setNewTag] = useState({ name: "", color: "#2563eb" });
  const [newView, setNewView] = useState({ name: "", status: "OPEN", priority: "" });
  const [newWorkflow, setNewWorkflow] = useState({ fromStatus: "OPEN", toStatus: "RESOLVED", allowedMinLevel: 7, requireComment: false });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/helpdesk/config");
    const json = await res.json();
    if (res.ok) setConfig(json.data);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveConfig = async (patch: Partial<ConfigData>, msg = "Settings saved") => {
    const res = await fetch("/api/v1/helpdesk/config", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const json = await res.json();
    if (res.ok) {
      setConfig(json.data);
      toast.success(msg);
    } else {
      toast.error("Failed to save settings");
    }
  };

  if (!config) return <div className="p-8 text-xs text-slate-500">Loading customization controls...</div>;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Customization & Controls</h1>
        <p className="text-xs text-slate-500">
          Custom fields (e.g. Shipment ID), field dependencies, tags & custom views, role permissions, and workflow transitions.
        </p>
      </div>

      {/* Custom Fields & Field Dependencies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Sliders className="h-4 w-4" /> Custom Ticket Fields
          </div>
          <div className="grid grid-cols-4 gap-2">
            <Input placeholder="Key (shipmentId)" value={newField.key} onChange={(e) => setNewField({ ...newField, key: e.target.value })} />
            <Input placeholder="Label (Shipment ID)" value={newField.label} onChange={(e) => setNewField({ ...newField, label: e.target.value })} />
            <select value={newField.type} onChange={(e) => setNewField({ ...newField, type: e.target.value as typeof newField.type })} className="h-9 border border-slate-200 rounded px-2 bg-white">
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="select">Select</option>
              <option value="date">Date</option>
            </select>
            <Button
              size="sm"
              onClick={() => {
                if (!newField.key || !newField.label) return;
                const opts = newField.options ? newField.options.split(",").map((s) => s.trim()).filter(Boolean) : [];
                saveConfig({ customFields: [...config.customFields, { key: newField.key, label: newField.label, type: newField.type, options: opts }] });
                setNewField({ key: "", label: "", type: "text", options: "" });
              }}
            >
              <Plus className="h-3.5 w-3.5 mr-1" /> Add
            </Button>
          </div>
          {newField.type === "select" && (
            <Input placeholder="Comma-separated options (e.g. Option A, Option B)" value={newField.options} onChange={(e) => setNewField({ ...newField, options: e.target.value })} />
          )}
          <div className="space-y-1.5">
            {config.customFields.map((cf, i) => (
              <div key={cf.key + i} className="flex justify-between items-center p-2 border border-slate-100 rounded bg-slate-50">
                <span><strong>{cf.label}</strong> ({cf.key}) · {cf.type}</span>
                <button
                  onClick={() => saveConfig({ customFields: config.customFields.filter((_, idx) => idx !== i) })}
                  className="text-red-500"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Field Dependencies */}
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900">Field Dependencies</div>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="Parent Field (moduleArea)" value={newDep.parentField} onChange={(e) => setNewDep({ ...newDep, parentField: e.target.value })} />
            <Input placeholder="Parent Value (Logistics)" value={newDep.parentValue} onChange={(e) => setNewDep({ ...newDep, parentValue: e.target.value })} />
            <Input placeholder="Child Field (issueType)" value={newDep.childField} onChange={(e) => setNewDep({ ...newDep, childField: e.target.value })} />
            <Input placeholder="Allowed Options (Delay, Damaged)" value={newDep.allowedOptions} onChange={(e) => setNewDep({ ...newDep, allowedOptions: e.target.value })} />
          </div>
          <Button
            size="sm"
            onClick={() => {
              if (!newDep.parentValue || !newDep.allowedOptions) return;
              saveConfig({
                fieldDependencies: [
                  ...config.fieldDependencies,
                  {
                    parentField: newDep.parentField,
                    parentValue: newDep.parentValue,
                    childField: newDep.childField,
                    allowedOptions: newDep.allowedOptions.split(",").map((s) => s.trim()).filter(Boolean),
                  },
                ],
              });
              setNewDep({ ...newDep, parentValue: "", allowedOptions: "" });
            }}
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> Add Dependency Rule
          </Button>
          <div className="space-y-1.5">
            {config.fieldDependencies.map((d, i) => (
              <div key={i} className="flex justify-between items-center p-2 border border-slate-100 rounded bg-slate-50">
                <span>If <strong>{d.parentField}={d.parentValue}</strong> → {d.childField}: [{d.allowedOptions.join(", ")}]</span>
                <button onClick={() => saveConfig({ fieldDependencies: config.fieldDependencies.filter((_, idx) => idx !== i) })} className="text-red-500">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Tags & Custom Views */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Tag className="h-4 w-4" /> Tags</div>
          <div className="flex gap-2">
            <Input placeholder="Tag name" value={newTag.name} onChange={(e) => setNewTag({ ...newTag, name: e.target.value })} />
            <Button size="sm" onClick={() => {
              if (!newTag.name) return;
              saveConfig({ tags: [...config.tags, newTag] });
              setNewTag({ name: "", color: "#2563eb" });
            }}>Add Tag</Button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {config.tags.map((tg, i) => (
              <span key={tg.name + i} className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 inline-flex items-center gap-1.5">
                #{tg.name}
                <button onClick={() => saveConfig({ tags: config.tags.filter((_, idx) => idx !== i) })} className="text-red-500">×</button>
              </span>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900">Saved Custom Views</div>
          <div className="flex gap-2">
            <Input placeholder="View Name" value={newView.name} onChange={(e) => setNewView({ ...newView, name: e.target.value })} />
            <select value={newView.status} onChange={(e) => setNewView({ ...newView, status: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="OPEN">OPEN</option>
              <option value="OVERDUE">OVERDUE</option>
              <option value="ON_HOLD">ON_HOLD</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
            <Button size="sm" onClick={() => {
              if (!newView.name) return;
              saveConfig({
                customViews: [
                  ...config.customViews,
                  { id: `view_${Date.now()}`, name: newView.name, filters: { status: newView.status }, createdByName: "Admin" },
                ],
              });
              setNewView({ name: "", status: "OPEN", priority: "" });
            }}>Save View</Button>
          </div>
          <div className="space-y-1">
            {config.customViews.map((v) => (
              <div key={v.id} className="flex justify-between items-center p-2 bg-slate-50 rounded">
                <span><strong>{v.name}</strong> ({JSON.stringify(v.filters)})</span>
                <button onClick={() => saveConfig({ customViews: config.customViews.filter((x) => x.id !== v.id) })} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Permissions & Workflows */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2"><Shield className="h-4 w-4" /> Role Permissions Matrix</div>
          <table className="w-full text-[11px]">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-1.5">Role</th>
                <th>View All</th>
                <th>Reply</th>
                <th>Delete</th>
                <th>SLA</th>
                <th>Rules</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {config.permissions.map((p, idx) => (
                <tr key={p.roleLevel}>
                  <td className="py-1.5 font-medium">{p.roleLabel}</td>
                  {(["canViewAll", "canReply", "canDelete", "canManageSla", "canManageRules"] as const).map((field) => (
                    <td key={field}>
                      <input
                        type="checkbox"
                        checked={p[field]}
                        onChange={(e) => {
                          const next = [...config.permissions];
                          next[idx] = { ...p, [field]: e.target.checked };
                          saveConfig({ permissions: next }, "Permissions updated");
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2"><GitCommitHorizontal className="h-4 w-4" /> Ticket Workflows</div>
          <div className="flex flex-wrap gap-2">
            <select value={newWorkflow.fromStatus} onChange={(e) => setNewWorkflow({ ...newWorkflow, fromStatus: e.target.value })} className="h-8 border rounded px-2 bg-white">
              <option value="OPEN">OPEN</option>
              <option value="REPLIED">REPLIED</option>
              <option value="ON_HOLD">ON_HOLD</option>
              <option value="RESOLVED">RESOLVED</option>
            </select>
            <span className="self-center">→</span>
            <select value={newWorkflow.toStatus} onChange={(e) => setNewWorkflow({ ...newWorkflow, toStatus: e.target.value })} className="h-8 border rounded px-2 bg-white">
              <option value="REPLIED">REPLIED</option>
              <option value="ON_HOLD">ON_HOLD</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <Button size="sm" onClick={() => saveConfig({ workflows: [...config.workflows, newWorkflow] })}>Add Transition</Button>
          </div>
          <div className="space-y-1">
            {config.workflows.map((w, i) => (
              <div key={i} className="flex justify-between items-center p-2 bg-slate-50 rounded">
                <span><strong>{w.fromStatus}</strong> → <strong>{w.toStatus}</strong> (Max Level L{w.allowedMinLevel})</span>
                <button onClick={() => saveConfig({ workflows: config.workflows.filter((_, idx) => idx !== i) })} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
