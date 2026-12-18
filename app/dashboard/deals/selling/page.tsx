"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Plus, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type SalesDoc = { _id: string; docNumber: string; stage: string; customerName: string; priceList: string; itemName: string; qty: number; rate: number; discountPct: number; totalAmount: number; stockReserved: boolean; loyaltyPoints: number; status: string };

const STAGES = ["QUOTATION", "PROFORMA", "SALES_ORDER", "DELIVERY_NOTE", "SALES_INVOICE", "CREDIT_NOTE"];

export default function ErpSellingPage() {
  const [docs, setDocs] = useState<SalesDoc[]>([]);
  const [analytics, setAnalytics] = useState({ totalRevenue: 0, grossProfit: 0, marginPct: 0 });
  const [form, setForm] = useState({ stage: "QUOTATION", customerName: "", priceList: "Standard Selling", itemName: "", qty: 2, rate: 3500, discountPct: 5, stockReserved: true });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/selling");
    const json = await res.json();
    if (res.ok) {
      setDocs(json.docs || []);
      setAnalytics(json.analytics || { totalRevenue: 0, grossProfit: 0, marginPct: 0 });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/selling", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      toast.success("Sales document created");
      setForm({ stage: "QUOTATION", customerName: "", priceList: "Standard Selling", itemName: "", qty: 2, rate: 3500, discountPct: 5, stockReserved: true });
      load();
    }
  };

  const updateStage = async (d: SalesDoc, stage: string) => {
    await fetch("/api/v1/erp/selling", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: d._id, stage, status: stage === "SALES_INVOICE" ? "PAID" : "CONFIRMED", stockReserved: d.stockReserved }),
    });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Selling & Quote-to-Cash</h1>
          <p className="text-xs text-slate-500">
            Quotations, Proforma Invoices, Sales Orders, Stock Reservation, Delivery Notes, Credit Notes, Pricing Rules & Gross Profit.
          </p>
        </div>
        <div className="flex gap-3 text-xs">
          <div className="bg-white border rounded-lg px-3 py-2">Revenue: <strong>₹{analytics.totalRevenue.toLocaleString()}</strong></div>
          <div className="bg-white border rounded-lg px-3 py-2 text-emerald-700">
            <TrendingUp className="h-3.5 w-3.5 inline mr-1" /> Gross Profit: <strong>₹{analytics.grossProfit.toLocaleString()} ({analytics.marginPct}%)</strong>
          </div>
        </div>
      </div>

      <form onSubmit={createDoc} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
        <select value={form.stage} onChange={(e) => setForm({ ...form, stage: e.target.value })} className="h-9 border rounded px-2 bg-white">
          {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <Input required placeholder="Customer Name *" value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} />
        <Input required placeholder="Item / Bundle *" value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} />
        <Input type="number" placeholder="Qty" value={form.qty} onChange={(e) => setForm({ ...form, qty: Number(e.target.value) })} />
        <Input type="number" placeholder="Rate ₹" value={form.rate} onChange={(e) => setForm({ ...form, rate: Number(e.target.value) })} />
        <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Create</Button>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Doc #</th>
              <th className="py-2 pr-2">Stage</th>
              <th className="py-2 pr-2">Customer</th>
              <th className="py-2 pr-2">Price List</th>
              <th className="py-2 pr-2">Item</th>
              <th className="py-2 pr-2">Total</th>
              <th className="py-2 pr-2">Loyalty</th>
              <th className="py-2">Pipeline</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {docs.map((d) => (
              <tr key={d._id}>
                <td className="py-2 pr-2 font-mono">{d.docNumber}</td>
                <td className="py-2 pr-2"><span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px]">{d.stage}</span></td>
                <td className="py-2 pr-2 font-medium">{d.customerName}</td>
                <td className="py-2 pr-2 text-slate-500">{d.priceList}</td>
                <td className="py-2 pr-2">{d.itemName} × {d.qty}</td>
                <td className="py-2 pr-2 font-semibold">₹{d.totalAmount.toLocaleString()}</td>
                <td className="py-2 pr-2 text-amber-600">{d.loyaltyPoints} pts</td>
                <td className="py-2">
                  <select value={d.stage} onChange={(e) => updateStage(d, e.target.value)} className="h-7 border rounded px-1.5 text-[11px] bg-white">
                    {STAGES.map((s) => <option key={s} value={s}>{s}</option>)}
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
