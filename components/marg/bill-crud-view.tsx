"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Ban, CheckCircle2, Download, FileCheck2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = { _id: string; name: string; group: string; gstin?: string; city?: string };
type Item = {
  _id: string;
  code: string;
  name: string;
  hsnCode?: string;
  batchNo?: string;
  purchaseRate: number;
  saleRate: number;
  gstPct: number;
  currentStock: number;
};
type Bill = {
  _id: string;
  billNo: string;
  billDate: string;
  status?: "DRAFT" | "APPROVED" | "POSTED" | "CANCELLED";
  ledgerId: string;
  ledgerName: string;
  partyGstin?: string;
  placeOfSupply?: string;
  supplierInvoiceNo?: string;
  items: {
    itemName: string;
    hsnCode?: string;
    qty: number;
    rate: number;
    discountPct?: number;
    gstPct: number;
    cgstAmount?: number;
    sgstAmount?: number;
    igstAmount?: number;
    amount: number;
  }[];
  taxableAmount?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  roundOff?: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: string;
  notes: string;
};

type GstPreview = {
  treatment: string;
  taxableAmount: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  roundOff: number;
  grandTotal: number;
};

type LineState = {
  itemId: string;
  itemName: string;
  code: string;
  hsnCode: string;
  batchNo: string;
  qty: number;
  rate: number;
  discountPct: number;
  gstPct: number;
};

export function MargBillCrudView({ billType }: { billType: "SALES" | "PURCHASE" }) {
  const isSales = billType === "SALES";
  const [bills, setBills] = useState<Bill[]>([]);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);

  const [open, setOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>("DRAFT");
  const [ledgerId, setLedgerId] = useState("");
  const [billDate, setBillDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [partyGstin, setPartyGstin] = useState("");
  const [supplierInvoiceNo, setSupplierInvoiceNo] = useState("");
  const [supplyType, setSupplyType] = useState<"REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED">("REGULAR");
  const [isRcm, setIsRcm] = useState(false);
  const [freight, setFreight] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineState[]>([]);
  const [preview, setPreview] = useState<GstPreview | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setBills([]);
      setLedgers([]);
      setItems([]);
      return;
    }
    const [bRes, lRes, iRes] = await Promise.all([
      fetch(`/api/v1/marg/bills?billType=${billType}&companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/items?companyId=${activeCompanyId}`),
    ]);
    const [bJson, lJson, iJson] = await Promise.all([bRes.json(), lRes.json(), iRes.json()]);
    if (bRes.ok) setBills(bJson.data || []);
    if (lRes.ok) setLedgers(lJson.data || []);
    if (iRes.ok) setItems(iJson.data || []);
  }, [billType, activeCompanyId]);

  useEffect(() => {
    load();
  }, [load]);

  // Server-side GST calculation preview (never duplicate GST math in UI)
  useEffect(() => {
    if (!open || !activeCompanyId || lines.length === 0 || (editId && editStatus !== "DRAFT")) {
      setPreview(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/v1/marg/gst", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "CALCULATE",
            companyId: activeCompanyId,
            placeOfSupply,
            partyGstin,
            supplyType,
            isRcm,
            freight,
            otherCharges,
            lines,
          }),
        });
        if (res.ok) {
          const j = await res.json();
          setPreview(j.data || null);
        }
      } catch {
        // ignore transient preview error
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [open, activeCompanyId, lines, placeOfSupply, partyGstin, supplyType, isRcm, freight, otherCharges, editId, editStatus]);

  const handleSelectLedger = (id: string) => {
    setLedgerId(id);
    const party = ledgers.find((l) => l._id === id);
    if (party) {
      if (party.gstin) setPartyGstin(party.gstin);
      if (party.city) setPlaceOfSupply(party.city);
    }
  };

  const openCreate = () => {
    setEditId(null);
    setEditStatus("DRAFT");
    setLedgerId("");
    setBillDate(new Date().toISOString().slice(0, 10));
    setPlaceOfSupply("");
    setPartyGstin("");
    setSupplierInvoiceNo("");
    setSupplyType("REGULAR");
    setIsRcm(false);
    setFreight(0);
    setOtherCharges(0);
    setNotes("");
    const first = items[0];
    setLines(
      first
        ? [
            {
              itemId: first._id,
              itemName: first.name,
              code: first.code,
              hsnCode: first.hsnCode || "",
              batchNo: first.batchNo || "",
              qty: 1,
              rate: isSales ? first.saleRate : first.purchaseRate,
              discountPct: 0,
              gstPct: first.gstPct,
            },
          ]
        : []
    );
    setOpen(true);
  };

  const openEdit = (b: Bill) => {
    setEditId(b._id);
    setEditStatus(b.status || "POSTED");
    setLedgerId(b.ledgerId);
    setBillDate(b.billDate.slice(0, 10));
    setPlaceOfSupply(b.placeOfSupply || "");
    setPartyGstin(b.partyGstin || "");
    setSupplierInvoiceNo(b.supplierInvoiceNo || "");
    setNotes(b.notes);
    setLines([]);
    setOpen(true);
  };

  const addLine = () => {
    const first = items[0];
    setLines((prev) => [
      ...prev,
      {
        itemId: first?._id || "",
        itemName: first?.name || "",
        code: first?.code || "",
        hsnCode: first?.hsnCode || "",
        batchNo: first?.batchNo || "",
        qty: 1,
        rate: first ? (isSales ? first.saleRate : first.purchaseRate) : 0,
        discountPct: 0,
        gstPct: first?.gstPct ?? 18,
      },
    ]);
  };

  const selectLineItem = (idx: number, itemId: string) => {
    const found = items.find((i) => i._id === itemId);
    if (!found) return;
    setLines((prev) =>
      prev.map((l, i) =>
        i === idx
          ? {
              ...l,
              itemId: found._id,
              itemName: found.name,
              code: found.code,
              hsnCode: found.hsnCode || "",
              batchNo: found.batchNo || "",
              rate: isSales ? found.saleRate : found.purchaseRate,
              gstPct: found.gstPct,
            }
          : l
      )
    );
  };

  const saveBill = async (mode: "SAVE_DRAFT" | "POST") => {
    const party = ledgers.find((l) => l._id === ledgerId);
    if (!party) return toast.error("Select a Party / Customer Ledger");

    setSubmitting(true);
    try {
      if (editId) {
        const res = await fetch("/api/v1/marg/bills", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editId,
            ledgerId: party._id,
            ledgerName: party.name,
            billDate,
            placeOfSupply,
            partyGstin,
            supplierInvoiceNo,
            notes,
          }),
        });
        const j = await res.json();
        if (!res.ok) return toast.error(j.error || "Failed to update bill");
        toast.success("Bill updated");
        setOpen(false);
        load();
        return;
      }

      if (!activeCompanyId) return toast.error("Please select or create a Company first");
      if (lines.length === 0) return toast.error("Add at least one item line");

      const res = await fetch("/api/v1/marg/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          companyId: activeCompanyId,
          billType,
          billDate,
          ledgerId: party._id,
          ledgerName: party.name,
          partyGstin,
          placeOfSupply,
          supplierInvoiceNo,
          supplyType,
          isRcm,
          freight,
          otherCharges,
          items: lines,
          notes,
        }),
      });
      const j = await res.json();
      if (!res.ok) return toast.error(j.error || "Failed to save bill");
      toast.success(mode === "SAVE_DRAFT" ? "Draft saved" : `${isSales ? "Sales" : "Purchase"} Bill posted to accounting & stock`);
      setOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const runAction = async (id: string, action: "APPROVE" | "POST" | "CANCEL") => {
    const res = await fetch("/api/v1/marg/bills", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action }),
    });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || `Failed to ${action.toLowerCase()} bill`);
    toast.success(`Bill ${action.toLowerCase()}ed`);
    load();
  };

  const removeDraft = async (id: string) => {
    const res = await fetch(`/api/v1/marg/bills?id=${id}`, { method: "DELETE" });
    const j = await res.json();
    if (!res.ok) return toast.error(j.error || "Cannot delete posted bill");
    toast.success("Draft bill deleted");
    load();
  };

  const downloadPdf = (b: Bill) => {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text(`${isSales ? "TAX INVOICE (SALES)" : "PURCHASE BILL"} - ${b.billNo}`, 14, 16);
    doc.setFontSize(10);
    doc.text(`Party: ${b.ledgerName}${b.partyGstin ? ` | GSTIN: ${b.partyGstin}` : ""}`, 14, 24);
    doc.text(`Date: ${new Date(b.billDate).toLocaleDateString()} | Status: ${b.status || "POSTED"}`, 14, 30);

    autoTable(doc, {
      startY: 36,
      head: [["Item", "HSN", "Qty", "Rate", "GST%", "Total"]],
      body: b.items.map((x) => [
        x.itemName,
        x.hsnCode || "-",
        String(x.qty),
        `Rs. ${x.rate.toFixed(2)}`,
        `${x.gstPct}%`,
        `Rs. ${x.amount.toFixed(2)}`,
      ]),
    });

    const finalY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 90;
    doc.text(`Grand Total: Rs. ${b.grandTotal.toLocaleString()} | Balance Due: Rs. ${b.balanceDue.toLocaleString()}`, 14, finalY + 10);
    doc.save(`${b.billNo}.pdf`);
  };

  return (
    <div className="space-y-4">
      <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">
            {isSales ? "2. Sales Bill (GST Invoice)" : "3. Purchase Bill (Inward)"}
          </h1>
          <p className="text-xs text-slate-500">
            {isSales
              ? "Draft, approve, post, and export GST sales invoices connected to accounting & stock."
              : "Record supplier invoices with duplicate-bill protection, ITC GST, and stock inward."}
          </p>
        </div>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4 mr-1.5" /> Add {isSales ? "Sales" : "Purchase"} Bill
        </Button>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-slate-50 border-b border-slate-200 text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3 border-r border-slate-200">Bill #</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Date</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Party</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Tax (GST)</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Total</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Balance</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Doc Status</th>
              <th className="py-2.5 px-3 border-r border-slate-200">Payment</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {bills.length === 0 ? (
              <tr>
                <td colSpan={9} className="py-8 text-center text-slate-400">
                  No bills yet. Click Add {isSales ? "Sales" : "Purchase"} Bill.
                </td>
              </tr>
            ) : (
              bills.map((b) => {
                const docStatus = b.status || "POSTED";
                const totalTax = (b.cgstTotal || 0) + (b.sgstTotal || 0) + (b.igstTotal || 0);
                return (
                  <tr key={b._id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-3 font-mono border-r border-slate-200">{b.billNo}</td>
                    <td className="py-2.5 px-3 border-r border-slate-200">{new Date(b.billDate).toLocaleDateString()}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900 border-r border-slate-200">
                      {b.ledgerName}
                      {b.partyGstin && <div className="text-[10px] font-mono text-slate-400">{b.partyGstin}</div>}
                    </td>
                    <td className="py-2.5 px-3 text-slate-600 border-r border-slate-200">₹{totalTax.toLocaleString()}</td>
                    <td className="py-2.5 px-3 font-semibold border-r border-slate-200">₹{b.grandTotal.toLocaleString()}</td>
                    <td className="py-2.5 px-3 text-red-600 font-semibold border-r border-slate-200">₹{b.balanceDue.toLocaleString()}</td>
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                          docStatus === "POSTED"
                            ? "bg-emerald-50 text-emerald-700"
                            : docStatus === "CANCELLED"
                              ? "bg-red-50 text-red-700"
                              : "bg-amber-50 text-amber-700"
                        }`}
                      >
                        {docStatus}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 border-r border-slate-200">
                      <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px]">{b.paymentStatus}</span>
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <div className="inline-flex gap-1">
                        {docStatus === "DRAFT" && (
                          <Button variant="outline" size="sm" className="h-7 px-2" title="Approve Draft" onClick={() => runAction(b._id, "APPROVE")}>
                            <CheckCircle2 className="h-3.5 w-3.5 text-blue-600" />
                          </Button>
                        )}
                        {(docStatus === "DRAFT" || docStatus === "APPROVED") && (
                          <Button variant="outline" size="sm" className="h-7 px-2" title="Post Bill" onClick={() => runAction(b._id, "POST")}>
                            <Send className="h-3.5 w-3.5 text-emerald-600" />
                          </Button>
                        )}
                        <Button variant="outline" size="sm" className="h-7 px-2" title="Download PDF" onClick={() => downloadPdf(b)}>
                          <Download className="h-3.5 w-3.5" />
                        </Button>
                        <Button variant="outline" size="sm" className="h-7 px-2" title="Edit" onClick={() => openEdit(b)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        {docStatus === "POSTED" ? (
                          <Button variant="outline" size="sm" className="h-7 px-2 text-red-600" title="Cancel & Reverse" onClick={() => runAction(b._id, "CANCEL")}>
                            <Ban className="h-3.5 w-3.5" />
                          </Button>
                        ) : docStatus === "DRAFT" ? (
                          <Button variant="outline" size="sm" className="h-7 px-2 text-red-600" title="Delete Draft" onClick={() => removeDraft(b._id)}>
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editId ? `Edit ${isSales ? "Sales" : "Purchase"} Bill` : `New ${isSales ? "Sales" : "Purchase"} Bill`}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <Label className="text-xs">Party Ledger *</Label>
                <select required value={ledgerId} onChange={(e) => handleSelectLedger(e.target.value)} className="w-full h-9 border rounded px-2 bg-white">
                  <option value="">Select Party *</option>
                  {ledgers.map((l) => (
                    <option key={l._id} value={l._id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <Label className="text-xs">Bill Date</Label>
                <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Place of Supply</Label>
                <Input placeholder="e.g. 27-Maharashtra" value={placeOfSupply} onChange={(e) => setPlaceOfSupply(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Party GSTIN</Label>
                <Input placeholder="15-char GSTIN" value={partyGstin} onChange={(e) => setPartyGstin(e.target.value.toUpperCase())} />
              </div>
              {!isSales && (
                <div>
                  <Label className="text-xs">Supplier Invoice #</Label>
                  <Input placeholder="Vendor Bill No" value={supplierInvoiceNo} onChange={(e) => setSupplierInvoiceNo(e.target.value)} />
                </div>
              )}
              <div>
                <Label className="text-xs">Supply Type</Label>
                <select value={supplyType} onChange={(e) => setSupplyType(e.target.value as typeof supplyType)} className="w-full h-9 border rounded px-2 bg-white">
                  <option value="REGULAR">Regular</option>
                  <option value="SEZ">SEZ</option>
                  <option value="EXPORT">Export</option>
                  <option value="EXEMPT">Exempt</option>
                  <option value="NIL_RATED">Nil-Rated</option>
                </select>
              </div>
              <div>
                <Label className="text-xs">Notes</Label>
                <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            </div>

            {!editId && (
              <div className="space-y-2 border-t pt-3">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-slate-700">Item Lines</span>
                  <Button type="button" variant="outline" size="sm" onClick={addLine}>
                    <Plus className="h-3.5 w-3.5 mr-1" /> Add Item
                  </Button>
                </div>
                {lines.map((l, idx) => (
                  <div key={idx} className="grid grid-cols-7 gap-2 items-center">
                    <select value={l.itemId} onChange={(e) => selectLineItem(idx, e.target.value)} className="h-8 border rounded px-2 bg-white col-span-2">
                      {items.map((it) => (
                        <option key={it._id} value={it._id}>
                          {it.name} ({it.currentStock})
                        </option>
                      ))}
                    </select>
                    <Input type="number" min={1} placeholder="Qty" value={l.qty} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="Rate" value={l.rate} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" min={0} max={100} placeholder="Disc%" value={l.discountPct} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, discountPct: Number(e.target.value) } : x)))} className="h-8" />
                    <Input type="number" placeholder="GST%" value={l.gstPct} onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstPct: Number(e.target.value) } : x)))} className="h-8" />
                    <Button type="button" variant="ghost" size="sm" className="h-8 text-red-500" onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}

                <div className="grid grid-cols-3 gap-2 pt-2 border-t">
                  <div>
                    <Label className="text-xs">Freight (₹)</Label>
                    <Input type="number" min={0} value={freight} onChange={(e) => setFreight(Number(e.target.value || 0))} className="h-8" />
                  </div>
                  <div>
                    <Label className="text-xs">Other Charges (₹)</Label>
                    <Input type="number" min={0} value={otherCharges} onChange={(e) => setOtherCharges(Number(e.target.value || 0))} className="h-8" />
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={isRcm} onChange={(e) => setIsRcm(e.target.checked)} />
                      <span>Reverse Charge (RCM)</span>
                    </label>
                  </div>
                </div>

                {preview && (
                  <div className="bg-slate-50 border rounded-lg p-3 flex flex-wrap justify-between items-center gap-2">
                    <div className="text-[11px] text-slate-600">
                      Treatment: <strong>{preview.treatment}</strong> · Taxable: ₹{preview.taxableAmount.toLocaleString()} · CGST: ₹{preview.cgstTotal.toLocaleString()} · SGST: ₹{preview.sgstTotal.toLocaleString()} · IGST: ₹{preview.igstTotal.toLocaleString()}
                    </div>
                    <div className="font-bold text-sm text-slate-900">Grand Total: ₹{preview.grandTotal.toLocaleString()}</div>
                  </div>
                )}
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Close
              </Button>
              {editId ? (
                <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")}>
                  Update Bill
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => saveBill("SAVE_DRAFT")}>
                    <FileCheck2 className="h-3.5 w-3.5 mr-1" /> Save Draft
                  </Button>
                  <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")}>
                    <Send className="h-3.5 w-3.5 mr-1" /> Post {isSales ? "Invoice" : "Bill"}
                  </Button>
                </>
              )}
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
