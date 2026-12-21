"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Ban, Pencil, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string };
type CashBank = { _id: string; name: string; currentBalance: number };
type Bill = { _id: string; billNo: string; ledgerId: string; balanceDue: number };
type Voucher = { _id: string; voucherNo: string; voucherDate: string; status?: string; ledgerId: string; ledgerName: string; billNo: string; cashBankName: string; amount: number; unallocatedAmount?: number; mode: string; referenceNo: string; narration: string };

export function MargVoucherCrudView({ voucherType }: { voucherType: "RECEIPT" | "PAYMENT" }) {
  const isReceipt = voucherType === "RECEIPT";
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [accounts, setAccounts] = useState<CashBank[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({
    ledgerId: "",
    billId: "",
    cashBankId: "",
    amount: 0,
    mode: "CASH",
    referenceNo: "",
    narration: "",
    voucherDate: new Date().toISOString().slice(0, 10),
  });
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setVouchers([]);
      setLedgers([]);
      setAccounts([]);
      setBills([]);
      return;
    }
    const [vRes, lRes, cRes, bRes] = await Promise.all([
      fetch(`/api/v1/marg/vouchers?voucherType=${voucherType}&companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/cash-bank?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/bills?billType=${isReceipt ? "SALES" : "PURCHASE"}&companyId=${activeCompanyId}`),
    ]);
    const [vJ, lJ, cJ, bJ] = await Promise.all([vRes.json(), lRes.json(), cRes.json(), bRes.json()]);
    if (vRes.ok) setVouchers(vJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (cRes.ok) setAccounts(cJ.data || []);
    if (bRes.ok) setBills(bJ.data || []);
  }, [voucherType, isReceipt, activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm({ ledgerId: "", billId: "", cashBankId: "", amount: 0, mode: "CASH", referenceNo: "", narration: "", voucherDate: new Date().toISOString().slice(0, 10) });
    setOpen(true);
  };

  const openEdit = (v: Voucher) => {
    setEditId(v._id);
    setForm({ ...form, ledgerId: v.ledgerId, amount: v.amount, mode: v.mode, referenceNo: v.referenceNo, narration: v.narration, voucherDate: v.voucherDate.slice(0, 10) });
    setOpen(true);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editId) {
      const res = await fetch("/api/v1/marg/vouchers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editId, amount: form.amount, mode: form.mode, referenceNo: form.referenceNo, narration: form.narration }),
      });
      if (!res.ok) return toast.error("Update failed");
      toast.success("Voucher updated");
      setOpen(false);
      load();
      return;
    }

    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    const party = ledgers.find((l) => l._id === form.ledgerId);
    const acc = accounts.find((a) => a._id === form.cashBankId);
    const bill = bills.find((b) => b._id === form.billId);
    if (!party || !acc) return toast.error("Select Party Ledger and Cash/Bank Account");

    const res = await fetch("/api/v1/marg/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        companyId: activeCompanyId,
        voucherType,
        voucherDate: form.voucherDate,
        ledgerId: party._id,
        ledgerName: party.name,
        billId: bill?._id || null,
        billNo: bill?.billNo || "",
        cashBankId: acc._id,
        cashBankName: acc.name,
        amount: form.amount,
        mode: form.mode,
        referenceNo: form.referenceNo,
        narration: form.narration,
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to save voucher");
    toast.success(`${isReceipt ? "Receipt" : "Payment"} posted & journal/balances updated`);
    setOpen(false);
    load();
  };

  const cancelVoucher = async (id: string) => {
    const res = await fetch("/api/v1/marg/vouchers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "CANCEL" }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to cancel voucher");
    toast.success("Voucher cancelled & journal/balances reversed");
    load();
  };

  const partyBills = bills.filter((b) => !form.ledgerId || b.ledgerId === form.ledgerId);

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {isReceipt ? "5. Receipt (Received Amount)" : "6. Payment (Debit Amount)"}
          </h1>
          <p className="text-xs text-slate-500">
            {isReceipt ? "Record received amounts and link to Sales Bills." : "Record payments made and link to Purchase Bills."}
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add {isReceipt ? "Receipt" : "Payment"}
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Voucher #</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Party</th>
              <th className="py-2.5 px-3">Linked Bill</th>
              <th className="py-2.5 px-3">Cash / Bank</th>
              <th className="py-2.5 px-3">Mode</th>
              <th className="py-2.5 px-3">Amount</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {vouchers.length === 0 ? (
              <tr><td colSpan={9} className="py-8 text-center text-slate-400">No vouchers yet. Click Add {isReceipt ? "Receipt" : "Payment"}.</td></tr>
            ) : vouchers.map((v) => {
              const st = v.status || "POSTED";
              return (
              <tr key={v._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{v.voucherNo}</td>
                <td className="py-2.5 px-3">{new Date(v.voucherDate).toLocaleDateString()}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900">{v.ledgerName}</td>
                <td className="py-2.5 px-3 font-mono text-blue-600">{v.billNo || "On Account"}{v.unallocatedAmount ? ` (Adv: ₹${v.unallocatedAmount})` : ""}</td>
                <td className="py-2.5 px-3">{v.cashBankName}</td>
                <td className="py-2.5 px-3">{v.mode}</td>
                <td className={`py-2.5 px-3 font-bold ${isReceipt ? "text-emerald-700" : "text-red-600"}`}>₹{v.amount.toLocaleString()}</td>
                <td className="py-2.5 px-3"><span className={`px-2 py-0.5 rounded text-[10px] ${st === "CANCELLED" ? "bg-red-50 text-red-700" : "bg-emerald-50 text-emerald-700"}`}>{st}</span></td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(v)}><Pencil className="h-3.5 w-3.5" /></Button>
                    {st !== "CANCELLED" && (
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" title="Cancel & Reverse" onClick={() => cancelVoucher(v._id)}><Ban className="h-3.5 w-3.5" /></Button>
                    )}
                  </div>
                </td>
              </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editId ? `Edit ${isReceipt ? "Receipt" : "Payment"}` : `Add ${isReceipt ? "Receipt" : "Payment"}`}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <Label className="text-xs">Party Ledger *</Label>
              <select disabled={!!editId} required value={form.ledgerId} onChange={(e) => setForm({ ...form, ledgerId: e.target.value, billId: "" })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Select Party *</option>
                {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Link to Bill (Optional)</Label>
              <select disabled={!!editId} value={form.billId} onChange={(e) => {
                const b = bills.find((x) => x._id === e.target.value);
                setForm({ ...form, billId: e.target.value, amount: b ? b.balanceDue : form.amount });
              }} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">On Account</option>
                {partyBills.map((b) => <option key={b._id} value={b._id}>{b.billNo} (Due: ₹{b.balanceDue})</option>)}
              </select>
            </div>
            <div>
              <Label className="text-xs">Cash / Bank *</Label>
              <select disabled={!!editId} required value={form.cashBankId} onChange={(e) => setForm({ ...form, cashBankId: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="">Select Account *</option>
                {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
              </select>
            </div>
            <div><Label className="text-xs">Amount ₹ *</Label><Input required type="number" min={1} value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} /></div>
            <div>
              <Label className="text-xs">Mode</Label>
              <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="CASH">Cash</option>
                <option value="BANK">Bank Transfer</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="NEFT">NEFT</option>
                <option value="RTGS">RTGS</option>
              </select>
            </div>
            <div><Label className="text-xs">Date</Label><Input type="date" value={form.voucherDate} onChange={(e) => setForm({ ...form, voucherDate: e.target.value })} /></div>
            <div><Label className="text-xs">Reference / UTR</Label><Input value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} /></div>
            <div><Label className="text-xs">Narration</Label><Input value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} /></div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
