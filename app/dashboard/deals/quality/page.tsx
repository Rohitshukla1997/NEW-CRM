"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type QualityRecord = { _id: string; recordNo: string; kind: string; title: string; referenceType: string; referenceNo: string; inspectorName: string; status: string; notes: string };

export default function ErpQualityPage() {
  const [records, setRecords] = useState<QualityRecord[]>([]);
  const [form, setForm] = useState({ kind: "INSPECTION", title: "", referenceType: "PURCHASE", referenceNo: "", status: "OPEN", notes: "" });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/quality");
    const json = await res.json();
    if (res.ok) setRecords(json.records || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/quality", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      toast.success("Quality record created");
      setForm({ kind: "INSPECTION", title: "", referenceType: "PURCHASE", referenceNo: "", status: "OPEN", notes: "" });
      load();
    }
  };

  const updateStatus = async (id: string, status: string) => {
    await fetch("/api/v1/erp/quality", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Quality Management</h1>
        <p className="text-xs text-slate-500">
          Quality Goals, Standard Operating Procedures (SOPs), Reviews, Purchase/Stock/Manufacturing Inspections & Non-Conformance.
        </p>
      </div>

      <form onSubmit={createRecord} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
        <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="INSPECTION">Quality Inspection</option>
          <option value="NON_CONFORMANCE">Non-Conformance</option>
          <option value="GOAL">Quality Goal</option>
          <option value="SOP">SOP</option>
          <option value="REVIEW">Quality Review</option>
        </select>
        <Input required placeholder="Title / Parameter *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <select value={form.referenceType} onChange={(e) => setForm({ ...form, referenceType: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="PURCHASE">Purchase</option>
          <option value="STOCK">Stock</option>
          <option value="MANUFACTURING">Manufacturing</option>
          <option value="GENERAL">General</option>
        </select>
        <Input placeholder="Reference # (PO/WO)" value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} />
        <Input placeholder="Notes" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Add</Button>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <div className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5"><ClipboardCheck className="h-4 w-4" /> Quality Records ({records.length})</div>
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Record #</th>
              <th className="py-2 pr-2">Kind</th>
              <th className="py-2 pr-2">Title</th>
              <th className="py-2 pr-2">Reference</th>
              <th className="py-2 pr-2">Inspector</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {records.map((r) => (
              <tr key={r._id}>
                <td className="py-2 pr-2 font-mono">{r.recordNo}</td>
                <td className="py-2 pr-2">{r.kind}</td>
                <td className="py-2 pr-2 font-medium text-slate-900">{r.title}</td>
                <td className="py-2 pr-2 text-slate-500">{r.referenceType} {r.referenceNo ? `· ${r.referenceNo}` : ""}</td>
                <td className="py-2 pr-2">{r.inspectorName}</td>
                <td className="py-2">
                  <select value={r.status} onChange={(e) => updateStatus(r._id, e.target.value)} className="h-7 border rounded px-1.5 text-[11px] bg-white">
                    <option value="OPEN">OPEN</option>
                    <option value="PASSED">PASSED</option>
                    <option value="FAILED">FAILED</option>
                    <option value="CLOSED">CLOSED</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
