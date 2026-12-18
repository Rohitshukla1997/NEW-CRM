"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus, RefreshCw, Star, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Customer = {
  _id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  erpNextId: string;
  syncStatus: "SYNCED" | "PENDING" | "LOCAL";
  lastSyncedAt?: string | null;
  totalTickets: number;
  avgRating: number | null;
};

type FeedbackTicket = {
  _id: string;
  ticketNumber: string;
  subject: string;
  customerName: string;
  feedbackRating: number;
  feedbackComment: string;
  feedbackSubmittedAt: string;
  assignedToName: string;
};

export default function HelpdeskCustomersPage() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [feedbacks, setFeedbacks] = useState<FeedbackTicket[]>([]);
  const [form, setForm] = useState({ name: "", email: "", phone: "", company: "", erpNextId: "" });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/helpdesk/customers");
    const json = await res.json();
    if (res.ok) {
      setCustomers(json.customers || []);
      setFeedbacks(json.feedbackTickets || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/helpdesk/customers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (!res.ok) return toast.error("Failed to add customer");
    toast.success("Customer added");
    setForm({ name: "", email: "", phone: "", company: "", erpNextId: "" });
    load();
  };

  const syncWithErpNext = async (id: string) => {
    const res = await fetch("/api/v1/helpdesk/customers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    if (res.ok) {
      toast.success("Synced customer with ERPNext");
      load();
    }
  };

  const syncAllErp = async () => {
    const res = await fetch("/api/v1/helpdesk/customers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "SYNC_ALL" }),
    });
    const json = await res.json();
    if (res.ok) {
      toast.success(`Synced ${json.syncedCount ?? 0} CRM/ERPNext customer records`);
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Customer Management & Feedback</h1>
          <p className="text-xs text-slate-500">
            ERPNext-synced customer directory and post-resolution CSAT feedback ratings.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={syncAllErp}>
          <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Sync All from ERPNext / CRM
        </Button>
      </div>

      {/* Add Customer */}
      <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-xs">
        <Input required placeholder="Customer Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <Input placeholder="Phone" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <Input placeholder="Company" value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
        <Input placeholder="ERPNext ID (optional)" value={form.erpNextId} onChange={(e) => setForm({ ...form, erpNextId: e.target.value })} />
        <Button type="submit" size="sm">
          <Plus className="h-3.5 w-3.5 mr-1" /> Add Customer
        </Button>
      </form>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Customer Table */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Users className="h-4 w-4" /> Customers ({customers.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-2">Customer</th>
                  <th className="py-2 pr-2">Company</th>
                  <th className="py-2 pr-2">Tickets</th>
                  <th className="py-2 pr-2">ERPNext Sync</th>
                  <th className="py-2">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-400">No customers yet. Add one or click Sync All.</td>
                  </tr>
                ) : (
                  customers.map((c) => (
                    <tr key={c._id}>
                      <td className="py-2 pr-2">
                        <div className="font-medium text-slate-900">{c.name}</div>
                        <div className="text-[11px] text-slate-500">{c.email}</div>
                      </td>
                      <td className="py-2 pr-2 text-slate-600">
                        <Building2 className="h-3 w-3 inline mr-1 text-slate-400" />
                        {c.company || "—"}
                      </td>
                      <td className="py-2 pr-2">
                        {c.totalTickets} {c.avgRating ? `(${c.avgRating}★)` : ""}
                      </td>
                      <td className="py-2 pr-2">
                        <span className={`px-2 py-0.5 rounded text-[10px] border ${c.syncStatus === "SYNCED" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-100 text-slate-600"}`}>
                          {c.syncStatus} {c.erpNextId ? `· ${c.erpNextId}` : ""}
                        </span>
                      </td>
                      <td className="py-2">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => syncWithErpNext(c._id)}>
                          Sync
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* CSAT Feedback */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
            <Star className="h-4 w-4 text-amber-500" /> Customer Feedback ({feedbacks.length})
          </div>
          <div className="space-y-2 max-h-[55vh] overflow-y-auto">
            {feedbacks.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-400">
                No feedback ratings submitted yet. Customers can rate resolved tickets in Self-Service.
              </div>
            ) : (
              feedbacks.map((f) => (
                <div key={f._id} className="p-3 border border-slate-200 rounded-lg text-xs space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="font-mono text-slate-500">{f.ticketNumber} · {f.customerName}</span>
                    <span className="text-amber-500 font-semibold">{"★".repeat(f.feedbackRating)}{"☆".repeat(5 - f.feedbackRating)}</span>
                  </div>
                  <div className="font-medium text-slate-900">{f.subject}</div>
                  {f.feedbackComment && <p className="text-slate-600 italic">&ldquo;{f.feedbackComment}&rdquo;</p>}
                  <div className="text-[10px] text-slate-400">Handled by {f.assignedToName}</div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
