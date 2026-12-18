"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Factory, Layers, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Bom = { _id: string; bomCode: string; finishedItem: string; version: string; scrapPct: number; totalCost: number; components: { itemName: string; qty: number; rate: number }[] };
type WorkOrder = { _id: string; workOrderNo: string; kind: string; bomCode: string; itemToManufacture: string; workstation: string; qtyPlanned: number; qtyCompleted: number; downtimeMinutes: number; subcontractor: string; status: string };

export default function ErpManufacturingPage() {
  const [boms, setBoms] = useState<Bom[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [bomForm, setBomForm] = useState({ finishedItem: "", version: "v1.0", scrapPct: 2, compName: "Raw PCB Board", compQty: 1, compRate: 850 });
  const [woForm, setWoForm] = useState({ kind: "WORK_ORDER", bomCode: "", itemToManufacture: "", workstation: "Assembly Line 1", qtyPlanned: 10, subcontractor: "" });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/manufacturing");
    const json = await res.json();
    if (res.ok) {
      setBoms(json.boms || []);
      setWorkOrders(json.workOrders || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createBom = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/manufacturing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "BOM",
        finishedItem: bomForm.finishedItem,
        version: bomForm.version,
        scrapPct: bomForm.scrapPct,
        components: [{ itemName: bomForm.compName, qty: bomForm.compQty, rate: bomForm.compRate }],
      }),
    });
    if (res.ok) {
      toast.success("BOM created with cost rollup");
      setBomForm({ finishedItem: "", version: "v1.0", scrapPct: 2, compName: "Raw PCB Board", compQty: 1, compRate: 850 });
      load();
    }
  };

  const createWo = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/manufacturing", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(woForm),
    });
    if (res.ok) {
      toast.success("Manufacturing order created");
      setWoForm({ kind: "WORK_ORDER", bomCode: "", itemToManufacture: "", workstation: "Assembly Line 1", qtyPlanned: 10, subcontractor: "" });
      load();
    }
  };

  const updateWoStatus = async (w: WorkOrder, status: string) => {
    await fetch("/api/v1/erp/manufacturing", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: w._id, status, qtyCompleted: status === "COMPLETED" ? w.qtyPlanned : w.qtyCompleted }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Manufacturing & MRP</h1>
        <p className="text-xs text-slate-500">
          Multi-level Bills of Materials (BOMs) with scrap & cost rollups, Production Planning, Work Orders, Job Cards & Subcontracting.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form onSubmit={createBom} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5"><Layers className="h-4 w-4" /> Create Bill of Materials (BOM)</div>
          <div className="grid grid-cols-3 gap-2">
            <Input required placeholder="Finished Item *" value={bomForm.finishedItem} onChange={(e) => setBomForm({ ...bomForm, finishedItem: e.target.value })} />
            <Input placeholder="Version (v1.0)" value={bomForm.version} onChange={(e) => setBomForm({ ...bomForm, version: e.target.value })} />
            <Input type="number" placeholder="Scrap %" value={bomForm.scrapPct} onChange={(e) => setBomForm({ ...bomForm, scrapPct: Number(e.target.value) })} />
            <Input placeholder="Component Item" value={bomForm.compName} onChange={(e) => setBomForm({ ...bomForm, compName: e.target.value })} />
            <Input type="number" placeholder="Comp Qty" value={bomForm.compQty} onChange={(e) => setBomForm({ ...bomForm, compQty: Number(e.target.value) })} />
            <Input type="number" placeholder="Comp Rate ₹" value={bomForm.compRate} onChange={(e) => setBomForm({ ...bomForm, compRate: Number(e.target.value) })} />
          </div>
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Create BOM</Button>
        </form>

        <form onSubmit={createWo} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5"><Factory className="h-4 w-4" /> Production / Work Order / Subcontracting</div>
          <div className="grid grid-cols-2 gap-2">
            <select value={woForm.kind} onChange={(e) => setWoForm({ ...woForm, kind: e.target.value })} className="h-9 border rounded px-2 bg-white">
              <option value="WORK_ORDER">Work Order</option>
              <option value="PRODUCTION_PLAN">Production Plan (MRP)</option>
              <option value="JOB_CARD">Shop Floor Job Card</option>
              <option value="SUBCONTRACTING">Subcontracting Order</option>
            </select>
            <Input required placeholder="Item to Manufacture *" value={woForm.itemToManufacture} onChange={(e) => setWoForm({ ...woForm, itemToManufacture: e.target.value })} />
            <Input placeholder="Workstation" value={woForm.workstation} onChange={(e) => setWoForm({ ...woForm, workstation: e.target.value })} />
            <Input type="number" placeholder="Planned Qty" value={woForm.qtyPlanned} onChange={(e) => setWoForm({ ...woForm, qtyPlanned: Number(e.target.value) })} />
          </div>
          <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Create Order</Button>
        </form>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
          <div className="font-semibold text-sm text-slate-900">Bills of Materials ({boms.length})</div>
          {boms.map((b) => (
            <div key={b._id} className="p-2.5 border rounded-lg flex justify-between items-center">
              <div>
                <div className="font-medium text-slate-900">{b.bomCode} · {b.finishedItem} ({b.version})</div>
                <div className="text-slate-500">Scrap: {b.scrapPct}% · {b.components?.length || 0} components</div>
              </div>
              <div className="font-semibold text-slate-900">₹{b.totalCost.toLocaleString()}</div>
            </div>
          ))}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
          <div className="font-semibold text-sm text-slate-900 mb-2">Shop Floor & Work Orders ({workOrders.length})</div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-2">Order #</th>
                <th className="py-2 pr-2">Kind</th>
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2">Workstation</th>
                <th className="py-2 pr-2">Qty</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {workOrders.map((w) => (
                <tr key={w._id}>
                  <td className="py-2 pr-2 font-mono">{w.workOrderNo}</td>
                  <td className="py-2 pr-2">{w.kind}</td>
                  <td className="py-2 pr-2 font-medium">{w.itemToManufacture}</td>
                  <td className="py-2 pr-2 text-slate-500">{w.workstation}</td>
                  <td className="py-2 pr-2">{w.qtyCompleted}/{w.qtyPlanned}</td>
                  <td className="py-2">
                    <select value={w.status} onChange={(e) => updateWoStatus(w, e.target.value)} className="h-7 border rounded px-1.5 text-[11px] bg-white">
                      <option value="PLANNED">PLANNED</option>
                      <option value="IN_PROGRESS">IN_PROGRESS</option>
                      <option value="COMPLETED">COMPLETED</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
