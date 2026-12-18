"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, Star, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type ProcurementDoc = { _id: string; docNumber: string; stage: string; supplierName: string; itemName: string; qty: number; unitCost: number; freightCost: number; totalAmount: number; status: string };
type Supplier = { _id: string; name: string; email: string; phone: string; rating: number; isApproved: boolean; onTimeRate: number; outstandingPayable: number };

const STAGES = ["MATERIAL_REQUEST", "SUPPLIER_QUOTATION", "PURCHASE_ORDER", "PURCHASE_RECEIPT", "PURCHASE_INVOICE", "LANDED_COST"];

export default function ErpBuyingPage() {
  const [docs, setDocs] = useState<ProcurementDoc[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [docForm, setDocForm] = useState({ stage: "PURCHASE_ORDER", supplierName: "", itemName: "", qty: 10, unitCost: 1200, freightCost: 500 });
  const [supForm, setSupForm] = useState({ name: "", email: "", phone: "", rating: 4.5 });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/buying");
    const json = await res.json();
    if (res.ok) {
      setDocs(json.docs || []);
      setSuppliers(json.suppliers || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/buying", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(docForm),
    });
    if (res.ok) {
      toast.success("Procurement document created");
      setDocForm({ stage: "PURCHASE_ORDER", supplierName: "", itemName: "", qty: 10, unitCost: 1200, freightCost: 500 });
      load();
    }
  };

  const createSupplier = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/buying", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "SUPPLIER", ...supForm }),
    });
    if (res.ok) {
      toast.success("Supplier added");
      setSupForm({ name: "", email: "", phone: "", rating: 4.5 });
      load();
    }
  };

  const advanceStage = async (d: ProcurementDoc, stage: string) => {
    await fetch("/api/v1/erp/buying", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d._id, stage, status: stage === "PURCHASE_INVOICE" ? "COMPLETED" : "APPROVED" }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Buying & Procurement</h1>
        <p className="text-xs text-slate-500">
          Material Requests, Supplier Quotations, Purchase Orders, Receipts, Invoices, Landed Costs, and Approved Supplier Management.
        </p>
      </div>

      <form onSubmit={createDoc} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
        <select value={docForm.stage} onChange={(e) => setDocForm({ ...docForm, stage: e.target.value })} className="h-9 border rounded px-2 bg-white">
          {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Input required placeholder="Supplier Name *" value={docForm.supplierName} onChange={(e) => setDocForm({ ...docForm, supplierName: e.target.value })} />
        <Input required placeholder="Item Name *" value={docForm.itemName} onChange={(e) => setDocForm({ ...docForm, itemName: e.target.value })} />
        <Input type="number" placeholder="Qty" value={docForm.qty} onChange={(e) => setDocForm({ ...docForm, qty: Number(e.target.value) })} />
        <Input type="number" placeholder="Unit Cost + Freight" value={docForm.unitCost} onChange={(e) => setDocForm({ ...docForm, unitCost: Number(e.target.value) })} />
        <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Create Doc</Button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
          <div className="text-sm font-semibold text-slate-900 mb-3 flex items-center gap-2"><Truck className="h-4 w-4" /> Procurement Cycle ({docs.length})</div>
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b text-left text-slate-500">
                <th className="py-2 pr-2">Doc #</th>
                <th className="py-2 pr-2">Stage</th>
                <th className="py-2 pr-2">Supplier</th>
                <th className="py-2 pr-2">Item</th>
                <th className="py-2 pr-2">Total (incl. Freight)</th>
                <th className="py-2">Update Stage</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {docs.map((d) => (
                <tr key={d._id}>
                  <td className="py-2 pr-2 font-mono">{d.docNumber}</td>
                  <td className="py-2 pr-2"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{d.stage}</span></td>
                  <td className="py-2 pr-2">{d.supplierName}</td>
                  <td className="py-2 pr-2">{d.itemName} (×{d.qty})</td>
                  <td className="py-2 pr-2 font-semibold">₹{d.totalAmount.toLocaleString()}</td>
                  <td className="py-2">
                    <select value={d.stage} onChange={(e) => advanceStage(d, e.target.value)} className="h-7 border rounded px-1.5 text-[11px] bg-white">
                      {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
          <div className="text-sm font-semibold text-slate-900">Approved Suppliers ({suppliers.length})</div>
          <form onSubmit={createSupplier} className="space-y-2 border-b pb-3">
            <Input required placeholder="Supplier Name" value={supForm.name} onChange={(e) => setSupForm({ ...supForm, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Email" value={supForm.email} onChange={(e) => setSupForm({ ...supForm, email: e.target.value })} />
              <Input placeholder="Phone" value={supForm.phone} onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })} />
            </div>
            <Button type="submit" size="sm" className="w-full">Add Supplier</Button>
          </form>
          <div className="space-y-2">
            {suppliers.map((s) => (
              <div key={s._id} className="p-2.5 border rounded-lg space-y-1">
                <div className="flex justify-between font-medium text-slate-900">
                  <span>{s.name}</span>
                  <span className="text-amber-500 flex items-center gap-0.5"><Star className="h-3 w-3 fill-amber-400" /> {s.rating}</span>
                </div>
                <div className="text-[11px] text-slate-500">On-Time: {s.onTimeRate}% · Payables: ₹{s.outstandingPayable.toLocaleString()}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
