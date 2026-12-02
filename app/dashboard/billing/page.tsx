"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Receipt, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface InvoiceItem {
  _id: string;
  invoiceNumber: string;
  invoiceType: string;
  customerName: string;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  grandTotal: number;
  paymentMode: string;
  paymentStatus: string;
}

export default function BillingPage() {
  const queryClient = useQueryClient();
  const [customerName, setCustomerName] = useState("");
  const [subtotal, setSubtotal] = useState("10000");
  const [paymentMode, setPaymentMode] = useState("UPI");

  const { data } = useQuery({
    queryKey: ["gst-invoices"],
    queryFn: async () => {
      const res = await fetch("/api/v1/invoices");
      if (!res.ok) throw new Error("Failed to load invoices");
      return (await res.json()) as { data: InvoiceItem[] };
    },
  });

  const invoices = data?.data ?? [];

  const handleCreateInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/invoices", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceType: "MANUAL_INVOICE",
        customerName,
        subtotal: Number(subtotal) || 0,
        gstPercent: 18,
        paymentMode,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create invoice");
      return;
    }
    toast.success("Manual GST Invoice created");
    setCustomerName("");
    await queryClient.invalidateQueries({ queryKey: ["gst-invoices"] });
  };

  const handleRefund = async (id: string) => {
    const res = await fetch("/api/v1/invoices", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    const payload = (await res.json()) as { reason?: string; error?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Refund blocked");
      return;
    }
    toast.success("Invoice refunded");
    await queryClient.invalidateQueries({ queryKey: ["gst-invoices"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Receipt className="h-5 w-5 text-[#2874f0]" />
          GST Billing &amp; Manual Invoices
        </h1>
        <p className="text-sm text-slate-500">
          Auto-numbered GST invoices (CGST/SGST/IGST), Manual Sales invoices,
          and Maker-Checker enforced refunds.
        </p>
      </div>

      <form
        onSubmit={handleCreateInvoice}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Customer Name</Label>
          <Input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g. Metro Transit"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Subtotal (before 18% GST)</Label>
          <Input
            type="number"
            min={0}
            value={subtotal}
            onChange={(e) => setSubtotal(e.target.value)}
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Payment Mode</Label>
          <Select
            value={paymentMode}
            onValueChange={(v) => v && setPaymentMode(v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["UPI", "CASH", "CARD", "BANK_TRANSFER"].map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="submit"
          className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Create Manual Invoice
        </Button>
      </form>

      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900">
          Invoices ({invoices.length})
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Invoice #</th>
                <th className="py-2 font-semibold">Customer</th>
                <th className="py-2 font-semibold text-right">Subtotal</th>
                <th className="py-2 font-semibold text-right">GST (18%)</th>
                <th className="py-2 font-semibold text-right">Grand Total</th>
                <th className="py-2 font-semibold">Status</th>
                <th className="py-2 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv._id}>
                  <td className="py-2 font-mono font-bold text-slate-800">
                    {inv.invoiceNumber}
                  </td>
                  <td className="py-2 font-semibold text-slate-900">
                    {inv.customerName}
                  </td>
                  <td className="py-2 font-mono text-right">
                    ${inv.subtotal.toLocaleString("en-US")}
                  </td>
                  <td className="py-2 font-mono text-right text-slate-600">
                    ${(inv.cgst + inv.sgst + inv.igst).toLocaleString("en-US")}
                  </td>
                  <td className="py-2 font-mono text-right font-bold text-slate-900">
                    ${inv.grandTotal.toLocaleString("en-US")}
                  </td>
                  <td className="py-2">
                    <Badge variant="outline" className="text-[11px]">
                      {inv.paymentStatus} ({inv.paymentMode})
                    </Badge>
                  </td>
                  <td className="py-2 text-right">
                    {inv.paymentStatus !== "REFUNDED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRefund(inv._id)}
                        className="h-7 text-xs"
                      >
                        Refund
                      </Button>
                    )}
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
