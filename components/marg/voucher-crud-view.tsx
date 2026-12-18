"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Ledger = { _id: string; name: string };
type CashBank = { _id: string; name: string; kind: string; currentBalance: number };
type Bill = { _id: string; billNo: string; ledgerId: string; ledgerName: string; grandTotal: number; balanceDue: number };
type Voucher = { _id: string; voucherNo: string; voucherDate: string; ledgerId: string; ledgerName: string; billNo: string; cashBankName: string; amount: number; mode: string; referenceNo: string; narration: string };

export function MargVoucherCrudView({ voucherType }: { voucherType: "RECEIPT" | "PAYMENT" }) {
  const isReceipt = voucherType === "RECEIPT";
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [accounts, setAccounts] = useState<CashBank[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);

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
  const [editId, setEditId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [vRes, lRes, cRes, bRes] = await Promise.all([
      fetch(`/api/v1/marg/vouchers?voucherType=${voucherType}`),
      fetch("/api/v1/marg/ledgers"),
      fetch("/api/v1/marg/cash-bank"),
      fetch(`/api/v1/marg/bills?billType=${isReceipt ? "SALES" : "PURCHASE"}`),
    ]);
    const [vJ, lJ, cJ, bJ] = await Promise.all([vRes.json(), lRes.json(), cRes.json(), bRes.json()]);
    if (vRes.ok) setVouchers(vJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (cRes.ok) setAccounts(cJ.data || []);
    if (bRes.ok) setBills(bJ.data || []);
  }, [voucherType, isReceipt]);

  useEffect(() => {
    load();
  }, [load]);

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
      setEditId(null);
      load();
      return;
    }

    const party = ledgers.find((l) => l._id === form.ledgerId);
    const acc = accounts.find((a) => a._id === form.cashBankId);
    const bill = bills.find((b) => b._id === form.billId);
    if (!party || !acc) return toast.error("Select Party Ledger and Cash/Bank Account");

    const res = await fetch("/api/v1/marg/vouchers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
    if (!res.ok) return toast.error("Failed to save voucher");
    toast.success(`${isReceipt ? "Receipt" : "Payment"} saved & balances updated`);
    setForm({ ...form, amount: 0, referenceNo: "", narration: "", billId: "" });
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/vouchers?id=${id}`, { method: "DELETE" });
    toast.success("Voucher deleted & balances reversed");
    load();
  };

  const partyBills = bills.filter((b) => !form.ledgerId || b.ledgerId === form.ledgerId);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">
          {isReceipt ? "5. Receipt (Received Amount)" : "6. Payment (Debit Amount)"}
        </h1>
        <p className="text-xs text-slate-500">
          {isReceipt
            ? "Record received amounts from customers, link to Sales Bills, and auto-update Sales Book & Cash/Bank."
            : "Record payments made to suppliers/parties, link to Purchase Bills, and auto-update Cash/Bank."}
        </p>
      </div>

      <form onSubmit={submit} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <select disabled={!!editId} required value={form.ledgerId} onChange={(e) => setForm({ ...form, ledgerId: e.target.value, billId: "" })} className="h-9 border rounded px-2 bg-white">
          <option value="">Select Party Ledger *</option>
          {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
        </select>
        <select disabled={!!editId} value={form.billId} onChange={(e) => {
          const b = bills.find((x) => x._id === e.target.value);
          setForm({ ...form, billId: e.target.value, amount: b ? b.balanceDue : form.amount });
        }} className="h-9 border rounded px-2 bg-white">
          <option value="">Link to {isReceipt ? "Sales" : "Purchase"} Bill (Optional)</option>
          {partyBills.map((b) => <option key={b._id} value={b._id}>{b.billNo} (Due: ₹{b.balanceDue})</option>)}
        </select>
        <select disabled={!!editId} required value={form.cashBankId} onChange={(e) => setForm({ ...form, cashBankId: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="">Cash / Bank Account *</option>
          {accounts.map((a) => <option key={a._id} value={a._id}>{a.name} (₹{a.currentBalance.toLocaleString()})</option>)}
        </select>
        <Input required type="number" min={1} placeholder="Amount ₹ *" value={form.amount || ""} onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })} />
        <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="CASH">Cash</option>
          <option value="BANK">Bank Transfer</option>
          <option value="UPI">UPI</option>
          <option value="CHEQUE">Cheque</option>
        </select>
        <Input type="date" value={form.voucherDate} onChange={(e) => setForm({ ...form, voucherDate: e.target.value })} />
        <Input placeholder="Reference / UTR" value={form.referenceNo} onChange={(e) => setForm({ ...form, referenceNo: e.target.value })} />
        <Input placeholder="Narration" value={form.narration} onChange={(e) => setForm({ ...form, narration: e.target.value })} />
        <div className="col-span-2 sm:col-span-4 flex gap-2">
          <Button type="submit" size="sm">
            {isReceipt ? <ArrowDownLeft className="h-3.5 w-3.5 mr-1 text-emerald-400" /> : <ArrowUpRight className="h-3.5 w-3.5 mr-1 text-red-400" />}
            {editId ? "Update Voucher" : `Save ${isReceipt ? "Receipt" : "Payment"}`}
          </Button>
          {editId && <Button type="button" variant="outline" size="sm" onClick={() => setEditId(null)}>Cancel</Button>}
        </div>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Voucher #</th>
              <th className="py-2 pr-2">Date</th>
              <th className="py-2 pr-2">Party</th>
              <th className="py-2 pr-2">Linked Bill</th>
              <th className="py-2 pr-2">Cash / Bank</th>
              <th className="py-2 pr-2">Mode</th>
              <th className="py-2 pr-2">Amount</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {vouchers.length === 0 ? (
              <tr><td colSpan={8} className="py-6 text-center text-slate-400">No vouchers recorded yet.</td></tr>
            ) : vouchers.map((v) => (
              <tr key={v._id}>
                <td className="py-2 pr-2 font-mono">{v.voucherNo}</td>
                <td className="py-2 pr-2">{new Date(v.voucherDate).toLocaleDateString()}</td>
                <td className="py-2 pr-2 font-medium text-slate-900">{v.ledgerName}</td>
                <td className="py-2 pr-2 font-mono text-blue-600">{v.billNo || "On Account"}</td>
                <td className="py-2 pr-2">{v.cashBankName}</td>
                <td className="py-2 pr-2">{v.mode}</td>
                <td className={`py-2 pr-2 font-bold ${isReceipt ? "text-emerald-700" : "text-red-600"}`}>₹{v.amount.toLocaleString()}</td>
                <td className="py-2 flex gap-2">
                  <button onClick={() => { setEditId(v._id); setForm({ ...form, ledgerId: v.ledgerId, amount: v.amount, mode: v.mode, referenceNo: v.referenceNo, narration: v.narration }); }} className="text-blue-600"><Pencil className="h-3.5 w-3.5" /></button>
                  <button onClick={() => remove(v._id)} className="text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
