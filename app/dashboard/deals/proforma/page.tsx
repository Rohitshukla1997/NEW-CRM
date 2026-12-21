"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRightLeft, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string };
type Item = { _id: string; code: string; name: string; saleRate: number; purchaseRate: number; gstPct: number };
type Proforma = {
  _id: string;
  docNo: string;
  docType: "PROFORMA" | "QUOTATION";
  docDate: string;
  ledgerId: string;
  ledgerName: string;
  items: { itemName: string; qty: number }[];
  grandTotal: number;
  notes: string;
  status: "DRAFT" | "SENT" | "CONVERTED";
  convertedToType: "" | "SALES" | "PURCHASE";
  convertedBillNo: string;
};

export default function MargProformaPage() {
  const [rows, setRows] = useState<Proforma[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [docType, setDocType] = useState<"PROFORMA" | "QUOTATION">("PROFORMA");
  const [ledgerId, setLedgerId] = useState("");
  const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<{ itemId: string; itemName: string; code: string; qty: number; rate: number; discountPct: number; gstPct: number }[]>([]);
  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setLedgers([]);
      setItems([]);
      return;
    }
    const [pRes, lRes, iRes] = await Promise.all([
      fetch(`/api/v1/marg/proforma?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/items?companyId=${activeCompanyId}`),
    ]);
    const [pJ, lJ, iJ] = await Promise.all([pRes.json(), lRes.json(), iRes.json()]);
    if (pRes.ok) setRows(pJ.data || []);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (iRes.ok) setItems(iJ.data || []);
  }, [activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setDocType("PROFORMA");
    setLedgerId("");
    setDocDate(new Date().toISOString().slice(0, 10));
    setNotes("");
    const first = items[0];
    setLines(
      first
        ? [{ itemId: first._id, itemName: first.name, code: first.code, qty: 1, rate: first.saleRate, discountPct: 0, gstPct: first.gstPct }]
        : []
    );
    setOpen(true);
  };

  const openEdit = (r: Proforma) => {
    setEditId(r._id);
    setDocType(r.docType);
    setLedgerId(r.ledgerId);
    setDocDate(r.docDate.slice(0, 10));
    setNotes(r.notes);
    setLines([]);
    setOpen(true);
  };

  const addLine = () => {
    const first = items[0];
    setLines((p) => [
      ...p,
      {
        itemId: first?._id || "",
        itemName: first?.name || "",
        code: first?.code || "",
        qty: 1,
        rate: first?.saleRate || 0,
        discountPct: 0,
        gstPct: first?.gstPct ?? 18,
      },
    ]);
  };

  const selectLineItem = (idx: number, itemId: string) => {
    const found = items.find((i) => i._id === itemId);
    if (!found) return;
    setLines((p) =>
      p.map((l, i) => (i === idx ? { ...l, itemId: found._id, itemName: found.name, code: found.code, rate: found.saleRate, gstPct: found.gstPct } : l))
    );
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const party = ledgers.find((l) => l._id === ledgerId);
    if (!party) return toast.error("Select a Party Ledger");

    if (editId) {
      const res = await fetch("/api/v1/marg/proforma", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editId, docType, docDate, ledgerId: party._id, ledgerName: party.name, notes }),
      });
      if (!res.ok) return toast.error("Failed to update");
      toast.success("Temp invoice updated");
      setOpen(false);
      load();
      return;
    }

    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    if (lines.length === 0) return toast.error("Add at least one item");
    const res = await fetch("/api/v1/marg/proforma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ companyId: activeCompanyId, docType, docDate, ledgerId: party._id, ledgerName: party.name, items: lines, notes }),
    });
    if (!res.ok) return toast.error("Failed to create");
    toast.success(`${docType === "PROFORMA" ? "Proforma Invoice" : "Quotation"} saved (Temp)`);
    setOpen(false);
    load();
  };

  const convertBill = async (id: string, targetType: "SALES" | "PURCHASE") => {
    const res = await fetch("/api/v1/marg/proforma", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "CONVERT", targetType }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Conversion failed");
    toast.success(`Converted to ${targetType} Bill ${json.convertedBill?.billNo}`);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/marg/proforma?id=${id}`, { method: "DELETE" });
    toast.success("Deleted");
    load();
  };

  const estTotal = lines.reduce((s, l) => s + Math.round(l.qty * l.rate * (1 - l.discountPct / 100) * (1 + l.gstPct / 100)), 0);

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">13. Proforma Invoice / Quotation</h1>
          <p className="text-xs text-slate-500">
            Create temporary Proforma Invoices or Quotations and convert them directly into a Sales Bill or Purchase Bill.
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add Proforma / Quotation
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Doc #</th>
              <th className="py-2.5 px-3">Type</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3">Party</th>
              <th className="py-2.5 px-3">Items</th>
              <th className="py-2.5 px-3">Total</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3 text-right">Actions & Convert</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr><td colSpan={8} className="py-8 text-center text-slate-400">No Proforma / Quotation records yet.</td></tr>
            ) : rows.map((r) => (
              <tr key={r._id} className="hover:bg-slate-50">
                <td className="py-2.5 px-3 font-mono">{r.docNo}</td>
                <td className="py-2.5 px-3"><span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{r.docType}</span></td>
                <td className="py-2.5 px-3">{new Date(r.docDate).toLocaleDateString()}</td>
                <td className="py-2.5 px-3 font-medium text-slate-900">{r.ledgerName}</td>
                <td className="py-2.5 px-3 text-slate-500">{r.items.map((x) => `${x.itemName}×${x.qty}`).join(", ")}</td>
                <td className="py-2.5 px-3 font-semibold">₹{r.grandTotal.toLocaleString()}</td>
                <td className="py-2.5 px-3">
                  {r.status === "CONVERTED" ? (
                    <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-medium">
                      {r.convertedToType} · {r.convertedBillNo}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 text-[10px]">TEMP ({r.status})</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right">
                  <div className="inline-flex flex-wrap justify-end gap-1.5">
                    {r.status !== "CONVERTED" && (
                      <>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] text-blue-700 border-blue-200 hover:bg-blue-50" onClick={() => convertBill(r._id, "SALES")}>
                          <ArrowRightLeft className="h-3 w-3 mr-1" /> To Sales
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-[11px] text-purple-700 border-purple-200 hover:bg-purple-50" onClick={() => convertBill(r._id, "PURCHASE")}>
                          <ArrowRightLeft className="h-3 w-3 mr-1" /> To Purchase
                        </Button>
                      </>
                    )}
                    <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}><Pencil className="h-3.5 w-3.5" /></Button>
                    <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Proforma / Quotation" : "Add Proforma Invoice / Quotation"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
              <div>
                <Label className="text-xs">Doc Type</Label>
                <select value={docType} onChange={(e) => setDocType(e.target.value as "PROFORMA" | "QUOTATION")} className="w-full h-9 border rounded px-2 bg-white">
                  <option value="PROFORMA">Proforma Invoice</option>
                  <option value="QUOTATION">Quotation</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Party Ledger *</Label>
                <select required value={ledgerId} onChange={(e) => setLedgerId(e.target.value)} className="w-full h-9 border rounded px-2 bg-white">
                  <option value="">Select Party *</option>
                  {ledgers.map((l) => <option key={l._id} value={l._id}>{l.name}</option>)}
                </select>
              </div>
              <div><Label className="text-xs">Date</Label><Input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} /></div>
              <div><Label className="text-xs">Notes</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></div>
            </div>

            {!editId && (
              <div className="space-y-2 border-t pt-3">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-700">Temp Invoice Items</span>
                  <Button type="button" variant="outline" size="sm" onClick={addLine}><Plus className="h-3.5 w-3.5 mr-1" /> Add Item</Button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-6 gap-2 items-center">
                    <select value={l.itemId} onChange={(e) => selectLineItem(idx, e.target.value)} className="h-8 border rounded px-2 bg-white col-span-2">
                      {items.map((it) => <option key={it._id} value={it._id}>{it.name}</option>)}
                    </select>
                    <Input type="number" min={1} placeholder="Qty" value={l.qty} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="Rate" value={l.rate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="GST%" value={l.gstPct} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstPct: Number(e.target.value) } : x)))} className="h-8" />
                    <Button type="button" variant="ghost" size="sm" className="h-8 text-red-500" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}><Trash2 className="h-3.5 w-3.5" /></Button>
                  </div>
                ))}
                {lines.length > 0 && <div className="text-right font-bold text-sm">Estimated Total: ₹{estTotal.toLocaleString()}</div>}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Save Temp Invoice"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
