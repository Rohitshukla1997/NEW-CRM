"use client";

import { useQuery } from "@tanstack/react-query";
import { Globe, FileText, PackageCheck, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";

export default function ExternalPortalPage() {
  const { data: ordersData } = useQuery({
    queryKey: ["portal-orders"],
    queryFn: async () => {
      const res = await fetch("/api/v1/orders");
      if (!res.ok) return { data: [] };
      return (await res.json()) as {
        data: { _id: string; orderNumber: string; customerName: string; totalAmount: number; fulfillmentStatus: string }[];
      };
    },
  });

  const { data: subsData } = useQuery({
    queryKey: ["portal-subs"],
    queryFn: async () => {
      const res = await fetch("/api/v1/subscriptions");
      if (!res.ok) return { data: [] };
      return (await res.json()) as {
        data: { _id: string; customerName: string; planName: string; renewalDate: string; status: string }[];
      };
    },
  });

  const orders = ordersData?.data ?? [];
  const subs = subsData?.data ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Globe className="h-5 w-5 text-[#2874f0]" />
          External Partner &amp; Customer Portal
        </h1>
        <p className="text-sm text-slate-500">
          Row-isolated self-service view for Customers, Dealers, Suppliers, and
          Read-Only Auditors.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <PackageCheck className="h-4 w-4 text-emerald-600" />
            Customer Orders ({orders.length})
          </div>
          {orders.slice(0, 4).map((o) => (
            <div
              key={o._id}
              className="flex items-center justify-between text-xs border-t border-slate-100 pt-2"
            >
              <span className="font-mono font-semibold">{o.orderNumber}</span>
              <Badge variant="outline">{o.fulfillmentStatus}</Badge>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <FileText className="h-4 w-4 text-[#2874f0]" />
            Active Subscriptions ({subs.length})
          </div>
          {subs.slice(0, 4).map((s) => (
            <div
              key={s._id}
              className="flex items-center justify-between text-xs border-t border-slate-100 pt-2"
            >
              <span className="font-semibold truncate">{s.planName}</span>
              <span className="font-mono text-slate-500">{s.renewalDate}</span>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Isolation &amp; Compliance
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            External accounts are restricted to{" "}
            <span className="font-mono font-semibold">explicit_records</span>{" "}
            scope, auto-expire on <span className="font-mono">validTo</span>,
            and log every read/export in{" "}
            <span className="font-mono">AuditEvent</span>.
          </p>
        </div>
      </div>
    </div>
  );
}
