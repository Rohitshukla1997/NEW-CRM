"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Ban, CheckCircle2, Download, FileCheck2, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LinkFieldSelect, type LinkFieldOption } from "@/components/ui/link-field-select";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Ledger = {
  _id: string;
  name: string;
  group: string;
  gstin?: string;
  city?: string;
  mobile?: string;
  creditLimit?: number;
  openingBalance?: number;
  openingType?: "DR" | "CR";
};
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
  status?: "CONTINUE" | "DISCONTINUE";
  isHidden?: boolean;
  defaultSaleQty?: number;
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
  freight: number;
  otherCharges: number;
  crDrNote: number;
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

function amountToWordsINR(amount: number): string {
  const num = Math.round(Math.abs(amount) * 100) / 100;
  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  const ones = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const twoDigits = (n: number): string => {
    if (n < 20) return ones[n];
    return `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`;
  };

  const threeDigits = (n: number): string => {
    if (n < 100) return twoDigits(n);
    return `${ones[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${twoDigits(n % 100)}` : ""}`;
  };

  const convert = (n: number): string => {
    if (n === 0) return "Zero";
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts: string[] = [];
    if (crore) parts.push(`${convert(crore)} Crore`);
    if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
    if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
    if (rest) parts.push(threeDigits(rest));
    return parts.join(" ");
  };

  const rupeeText = `Rupees ${convert(rupees)}`;
  return paise > 0 ? `${rupeeText} and ${twoDigits(paise)} Paise Only` : `${rupeeText} Only`;
}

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
  const [crDrType, setCrDrType] = useState<"CR" | "DR">("CR");
  const [crDrAmount, setCrDrAmount] = useState(0);
  // Empty string = auto round to the nearest rupee.
  const [roundOffInput, setRoundOffInput] = useState("");
  // Signed: credit note reduces the total, debit note adds to it.
  const crDrNote = crDrType === "CR" ? -Math.abs(crDrAmount) : Math.abs(crDrAmount);
  const manualRoundOff =
    roundOffInput.trim() === "" || !Number.isFinite(Number(roundOffInput)) ? null : Number(roundOffInput);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineState[]>([]);
  const [preview, setPreview] = useState<GstPreview | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Quick-create Customer / Supplier dialog state
  const [quickLedgerOpen, setQuickLedgerOpen] = useState(false);
  const [quickLedgerSaving, setQuickLedgerSaving] = useState(false);
  const [quickLedgerForm, setQuickLedgerForm] = useState({
    name: "",
    mobile: "",
    email: "",
    city: "",
    gstin: "",
    address: "",
  });

  // Quick-create Item dialog state
  const [quickItemOpen, setQuickItemOpen] = useState(false);
  const [quickItemLineIndex, setQuickItemLineIndex] = useState<number | null>(null);
  const [quickItemSaving, setQuickItemSaving] = useState(false);
  const [quickItemForm, setQuickItemForm] = useState({
    name: "",
    code: "",
    hsnCode: "",
    saleRate: 0,
    purchaseRate: 0,
    gstPct: 18,
    openingStock: 0,
  });

  const { companies, activeCompanyId, setActiveCompanyId } = useActiveMargCompany();
  const activeCompany = companies.find((c) => c._id === activeCompanyId);
  const partyEntityLabel = isSales ? "Customer" : "Supplier";
  const partyGroup = isSales ? "SUNDRY_DEBTOR" : "SUNDRY_CREDITOR";

  const ledgerOptions: LinkFieldOption[] = ledgers.map((l) => ({
    value: l._id,
    label: l.name.toUpperCase(),
    description: [l.city, l.gstin].filter(Boolean).join(" · ") || undefined,
    meta: {
      group: l.group === "SUNDRY_DEBTOR" ? "Customer" : "Supplier",
      mobile: l.mobile || "",
      city: l.city || "",
      gstin: l.gstin || "",
    },
  }));

  // Credit-limit check for customers: opening balance + unpaid posted/approved bills + this bill.
  const creditCheck = (() => {
    if (!isSales || editId) return null;
    const party = ledgers.find((l) => l._id === ledgerId);
    const limit = Number(party?.creditLimit || 0);
    if (!party || limit <= 0) return null;
    const opening = Number(party.openingBalance || 0) * (party.openingType === "CR" ? -1 : 1);
    const unpaid = bills
      .filter((b) => b.ledgerId === party._id && b.status !== "CANCELLED" && b.status !== "DRAFT")
      .reduce((sum, b) => sum + (b.balanceDue || 0), 0);
    const outstanding = opening + unpaid;
    const thisBill = preview?.grandTotal || 0;
    return { limit, outstanding, thisBill, after: outstanding + thisBill, exceeded: outstanding + thisBill > limit };
  })();
  const inr = (n: number) => `₹${n.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

  // Hidden and discontinued items are not offered for new lines.
  const itemOptions: LinkFieldOption[] = items.filter((it) => !it.isHidden && it.status !== "DISCONTINUE").map((it) => ({
    value: it._id,
    label: it.name,
    meta: {
      code: it.code || "",
      hsnCode: it.hsnCode || "",
      stock: String(it.currentStock ?? 0),
      rate: `₹${(isSales ? it.saleRate : it.purchaseRate).toLocaleString()}`,
      gstPct: `${it.gstPct}%`,
    },
  }));

  const openQuickCreateItem = (lineIdx: number, initialName: string) => {
    setQuickItemLineIndex(lineIdx);
    setQuickItemForm({
      name: initialName,
      code: "",
      hsnCode: "",
      saleRate: 0,
      purchaseRate: 0,
      gstPct: 18,
      openingStock: 0,
    });
    setQuickItemOpen(true);
  };

  const submitQuickCreateItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select a company first");
    if (!quickItemForm.name.trim()) return toast.error("Item name is required");
    setQuickItemSaving(true);
    try {
      const res = await fetch("/api/v1/marg/items", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompanyId,
          name: quickItemForm.name.trim(),
          code: quickItemForm.code.trim(),
          hsnCode: quickItemForm.hsnCode.trim(),
          saleRate: Number(quickItemForm.saleRate || 0),
          purchaseRate: Number(quickItemForm.purchaseRate || 0),
          gstPct: Number(quickItemForm.gstPct ?? 18),
          openingStock: Number(quickItemForm.openingStock || 0),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        toast.error(json.error || "Failed to create item");
        return;
      }
      const created: Item = {
        ...json.data,
        currentStock: json.data.currentStock || Number(quickItemForm.openingStock || 0),
      };
      setItems((prev) => [created, ...prev]);
      if (quickItemLineIndex !== null) {
        setLines((prev) =>
          prev.map((x, i) =>
            i === quickItemLineIndex
              ? {
                  ...x,
                  itemId: created._id,
                  itemName: created.name,
                  code: created.code,
                  hsnCode: created.hsnCode || "",
                  batchNo: created.batchNo || "",
                  rate: isSales ? created.saleRate : created.purchaseRate,
                  gstPct: created.gstPct,
                }
              : x
          )
        );
      }
      setQuickItemOpen(false);
      setQuickItemLineIndex(null);
      toast.success("Item created and selected");
    } finally {
      setQuickItemSaving(false);
    }
  };

  const openQuickCreateLedger = (initialName: string) => {
    setQuickLedgerForm({
      name: initialName,
      mobile: "",
      email: "",
      city: "",
      gstin: "",
      address: "",
    });
    setQuickLedgerOpen(true);
  };

  const submitQuickCreateLedger = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select a company first");
    if (!quickLedgerForm.name.trim()) return toast.error(`${partyEntityLabel} name is required`);
    setQuickLedgerSaving(true);
    try {
      const res = await fetch("/api/v1/marg/ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompanyId,
          name: quickLedgerForm.name.trim(),
          group: partyGroup,
          mobile: quickLedgerForm.mobile.trim(),
          email: quickLedgerForm.email.trim(),
          city: quickLedgerForm.city.trim(),
          gstin: quickLedgerForm.gstin.trim().toUpperCase(),
          address: quickLedgerForm.address.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        toast.error(json.error || `Failed to create ${partyEntityLabel.toLowerCase()}`);
        return;
      }
      const created: Ledger = json.data;
      setLedgers((prev) => [created, ...prev]);
      setLedgerId(created._id);
      if (created.gstin) setPartyGstin(created.gstin);
      if (created.city) setPlaceOfSupply(created.city);
      setQuickLedgerOpen(false);
      toast.success(`${partyEntityLabel} created and selected`);
    } finally {
      setQuickLedgerSaving(false);
    }
  };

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
    const selectedLines = lines.filter((l) => Boolean(l.itemId));
    if (!open || !activeCompanyId || selectedLines.length === 0 || (editId && editStatus !== "DRAFT")) {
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
            crDrNote,
            roundOff: manualRoundOff,
            lines: selectedLines,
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
  }, [open, activeCompanyId, lines, placeOfSupply, partyGstin, supplyType, isRcm, freight, otherCharges, crDrNote, manualRoundOff, editId, editStatus]);

  const handleSelectLedger = (id: string) => {
    setLedgerId(id);
    const party = ledgers.find((l) => l._id === id);
    if (party) {
      if (party.gstin) setPartyGstin(party.gstin.toUpperCase());
      if (party.city) setPlaceOfSupply(party.city.toUpperCase());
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
    setCrDrType("CR");
    setCrDrAmount(0);
    setRoundOffInput("");
    setNotes("");
    setLines([
      {
        itemId: "",
        itemName: "",
        code: "",
        hsnCode: "",
        batchNo: "",
        qty: 1,
        rate: 0,
        discountPct: 0,
        gstPct: 0,
      },
    ]);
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
    setLines((prev) => [
      ...prev,
      {
        itemId: "",
        itemName: "",
        code: "",
        hsnCode: "",
        batchNo: "",
        qty: 1,
        rate: 0,
        discountPct: 0,
        gstPct: 0,
      },
    ]);
  };

  const selectLineItem = (idx: number, itemId: string) => {
    if (!itemId) {
      setLines((prev) =>
        prev.map((l, i) =>
          i === idx
            ? {
                itemId: "",
                itemName: "",
                code: "",
                hsnCode: "",
                batchNo: "",
                qty: 1,
                rate: 0,
                discountPct: 0,
                gstPct: 0,
              }
            : l
        )
      );
      return;
    }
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
              ...(isSales && (found.defaultSaleQty ?? 0) > 0 ? { qty: found.defaultSaleQty as number } : {}),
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
            ledgerName: party.name.toUpperCase(),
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
      if (
        mode === "POST" &&
        creditCheck?.exceeded &&
        !window.confirm(
          `${party.name} will be over their credit limit.\n\nLimit: ${inr(creditCheck.limit)}\nOutstanding after this bill: ${inr(creditCheck.after)}\n\nPost the invoice anyway?`
        )
      ) {
        return;
      }

      const res = await fetch("/api/v1/marg/bills", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: mode,
          companyId: activeCompanyId,
          billType,
          billDate,
          ledgerId: party._id,
          ledgerName: party.name.toUpperCase(),
          partyGstin,
          placeOfSupply,
          supplierInvoiceNo,
          supplyType,
          isRcm,
          freight,
          otherCharges,
          crDrNote,
          roundOff: manualRoundOff,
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
    // "HGT/26-27/1001" -> "HGT-26-27-1001.pdf" (slashes are not allowed in file names).
    doc.save(`${b.billNo.replace(/[\\/]/g, "-")}.pdf`);
  };

  return (
    <div className="space-y-4">
      {!open ? (
        <>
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
              <th className="py-2.5 px-3 border-r border-slate-200">GSTIN</th>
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
                <td colSpan={10} className="py-8 text-center text-slate-400">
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
                    <td className="py-2.5 px-3 font-medium text-slate-900 border-r border-slate-200">{b.ledgerName}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap border-r border-slate-200">
                      {b.partyGstin || <span className="text-slate-400">—</span>}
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
        </>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Full-page Header (matching Company Profile Form) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 px-2.5">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {editId ? `Edit ${isSales ? "Sales" : "Purchase"} Bill` : `New ${isSales ? "Sales" : "Purchase"} Bill`}
                </h1>
                <p className="text-xs text-slate-500">
                  {isSales
                    ? "Enter customer details, GST invoice lines, and charges."
                    : "Enter supplier details, inward item lines, and ITC tax details."}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              {editId ? (
                <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")}>
                  Update Bill
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => saveBill("SAVE_DRAFT")}>
                    <FileCheck2 className="mr-1.5 h-3.5 w-3.5" /> Save Draft
                  </Button>
                  <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")}>
                    <Send className="mr-1.5 h-3.5 w-3.5" /> Post {isSales ? "Invoice" : "Bill"}
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Full-page Form Card */}
          <div className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="space-y-6 p-4 sm:p-6">
              {/* Section 1: Party & Invoice Details */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-900">Party &amp; Invoice Details</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <Label className="mb-1.5 block text-xs">
                      {partyEntityLabel} <span className="text-red-500">*</span>
                    </Label>
                    <LinkFieldSelect
                      value={ledgerId}
                      onChange={(id) => handleSelectLedger(id)}
                      options={ledgerOptions}
                      entityLabel={partyEntityLabel}
                      filterDescription={
                        <>
                          Filtered by: is enabled and <em className="italic">Company</em> equals{" "}
                          &ldquo;{activeCompany?.name || "Active Company"}&rdquo;.
                        </>
                      }
                      onCreateNew={openQuickCreateLedger}
                      advancedColumns={[
                        { key: "group", label: "Group" },
                        { key: "mobile", label: "Contact", mono: true },
                        { key: "city", label: "City" },
                        { key: "gstin", label: "GSTIN", mono: true },
                      ]}
                      required
                    />
                    {creditCheck && (
                      <p
                        className={`mt-1.5 rounded-md px-2 py-1 text-[11px] ${
                          creditCheck.exceeded ? "bg-red-50 text-red-700" : "bg-slate-50 text-slate-500"
                        }`}
                      >
                        {creditCheck.exceeded ? "Over credit limit: " : "Credit limit: "}
                        {inr(creditCheck.after)} of {inr(creditCheck.limit)} used
                        {creditCheck.thisBill > 0 && ` (incl. this bill ${inr(creditCheck.thisBill)})`}
                      </p>
                    )}
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Bill Date</Label>
                    <Input type="date" value={billDate} onChange={(e) => setBillDate(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Place of Supply</Label>
                    <Input
                      placeholder="e.g. 27-Maharashtra"
                      value={placeOfSupply}
                      onChange={(e) => setPlaceOfSupply(e.target.value.toUpperCase())}
                      className="h-9 text-xs uppercase"
                    />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Party GSTIN</Label>
                    <Input
                      placeholder="15-char GSTIN"
                      value={partyGstin}
                      onChange={(e) => setPartyGstin(e.target.value.toUpperCase())}
                      className="h-9 font-mono text-xs uppercase"
                    />
                  </div>
                  {!isSales && (
                    <div>
                      <Label className="mb-1.5 block text-xs">Supplier Invoice #</Label>
                      <Input
                        placeholder="Vendor Bill No"
                        value={supplierInvoiceNo}
                        onChange={(e) => setSupplierInvoiceNo(e.target.value.toUpperCase())}
                        className="h-9 text-xs uppercase"
                      />
                    </div>
                  )}
                  <div>
                    <Label className="mb-1.5 block text-xs">Supply Type</Label>
                    <select
                      value={supplyType}
                      onChange={(e) => setSupplyType(e.target.value as typeof supplyType)}
                      className="h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <option value="REGULAR">Regular</option>
                      <option value="SEZ">SEZ</option>
                      <option value="EXPORT">Export</option>
                      <option value="EXEMPT">Exempt</option>
                      <option value="NIL_RATED">Nil-Rated</option>
                    </select>
                  </div>
                  <div className={!isSales ? "md:col-span-3" : "md:col-span-1"}>
                    <Label className="mb-1.5 block text-xs">Notes</Label>
                    <Input value={notes} onChange={(e) => setNotes(e.target.value.toUpperCase())} placeholder="Optional invoice notes" className="h-9 text-xs uppercase" />
                  </div>
                </div>
              </div>

              {/* Section 2: Item Lines */}
              {!editId && (
                <div className="space-y-3 border-t border-slate-200 pt-5">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xs font-semibold text-slate-900">Item Lines</h2>
                    <Button type="button" variant="outline" size="sm" onClick={addLine} className="h-8 text-xs">
                      <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Item
                    </Button>
                  </div>

                  <div className="rounded-lg border border-slate-200">
                    <table className="w-full border-collapse text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                        <tr>
                          <th className="w-[34%] border-r border-slate-200 px-3 py-2">Item</th>
                          <th className="w-[10%] border-r border-slate-200 px-3 py-2">Qty</th>
                          <th className="w-[14%] border-r border-slate-200 px-3 py-2">Rate (₹)</th>
                          <th className="w-[10%] border-r border-slate-200 px-3 py-2">Disc %</th>
                          <th className="w-[10%] border-r border-slate-200 px-3 py-2">GST %</th>
                          <th className="w-[14%] border-r border-slate-200 px-3 py-2 text-right">Amount</th>
                          <th className="w-[8%] px-2 py-2 text-center"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {lines.length === 0 ? (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-slate-400">
                              No items added yet. Click Add Item to begin.
                            </td>
                          </tr>
                        ) : (
                          lines.map((l, idx) => {
                            const lineAmount = l.qty * l.rate * (1 - (l.discountPct || 0) / 100);
                            return (
                              <tr key={idx}>
                                <td className="border-r border-slate-200 px-2 py-2 align-middle">
                                  <LinkFieldSelect
                                    value={l.itemId}
                                    onChange={(id) => selectLineItem(idx, id)}
                                    options={itemOptions}
                                    placeholder="Select item..."
                                    entityLabel="Item"
                                    filterDescription={
                                      <>
                                        Filtered by: is enabled and <em className="italic">Company</em> equals{" "}
                                        &ldquo;{activeCompany?.name || "Active Company"}&rdquo;.
                                      </>
                                    }
                                    onCreateNew={(typed) => openQuickCreateItem(idx, typed)}
                                    advancedColumns={[
                                      { key: "code", label: "Code", mono: true },
                                      { key: "hsnCode", label: "HSN", mono: true },
                                      { key: "stock", label: "Stock", mono: true },
                                      { key: "rate", label: "Rate", mono: true },
                                      { key: "gstPct", label: "GST" },
                                    ]}
                                  />
                                </td>
                                <td className="border-r border-slate-200 px-2 py-2">
                                  <Input
                                    type="number"
                                    min={1}
                                    placeholder="Qty"
                                    value={l.qty}
                                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, qty: Number(e.target.value) } : x)))}
                                    className="h-9 text-xs"
                                  />
                                </td>
                                <td className="border-r border-slate-200 px-2 py-2">
                                  <Input
                                    type="number"
                                    placeholder="Rate"
                                    value={l.rate}
                                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, rate: Number(e.target.value) } : x)))}
                                    className="h-9 text-xs"
                                  />
                                </td>
                                <td className="border-r border-slate-200 px-2 py-2">
                                  <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    placeholder="Disc%"
                                    value={l.discountPct}
                                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, discountPct: Number(e.target.value) } : x)))}
                                    className="h-9 text-xs"
                                  />
                                </td>
                                <td className="border-r border-slate-200 px-2 py-2">
                                  <Input
                                    type="number"
                                    placeholder="GST%"
                                    value={l.gstPct}
                                    onChange={(e) => setLines((p) => p.map((x, i) => (i === idx ? { ...x, gstPct: Number(e.target.value) } : x)))}
                                    className="h-9 text-xs"
                                  />
                                </td>
                                <td className="border-r border-slate-200 px-3 py-2 text-right font-mono font-medium text-slate-900">
                                  ₹{lineAmount.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                                </td>
                                <td className="px-2 py-2 text-center">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="h-8 px-2 text-red-500 hover:text-red-700"
                                    onClick={() => setLines((p) => p.filter((_, i) => i !== idx))}
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Section 3: Charges & Tax Summary */}
                  <div className="grid grid-cols-1 gap-4 border-t border-slate-200 pt-5 md:grid-cols-2">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <div>
                        <Label className="mb-1.5 block text-xs">Freight (₹)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={freight}
                          onChange={(e) => setFreight(Number(e.target.value || 0))}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="mb-1.5 block text-xs">Other Charges (₹)</Label>
                        <Input
                          type="number"
                          min={0}
                          value={otherCharges}
                          onChange={(e) => setOtherCharges(Number(e.target.value || 0))}
                          className="h-9 text-xs"
                        />
                      </div>
                      <div>
                        <Label className="mb-1.5 block text-xs">CR/DR Note (₹)</Label>
                        <div className="flex gap-1.5">
                          <select
                            value={crDrType}
                            onChange={(e) => setCrDrType(e.target.value as "CR" | "DR")}
                            className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs"
                            aria-label="Note type"
                          >
                            <option value="CR">Credit (−)</option>
                            <option value="DR">Debit (+)</option>
                          </select>
                          <Input
                            type="number"
                            min={0}
                            value={crDrAmount}
                            onChange={(e) => setCrDrAmount(Math.abs(Number(e.target.value || 0)))}
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>
                      <div>
                        <Label className="mb-1.5 block text-xs">Round Off (₹)</Label>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="Auto"
                          value={roundOffInput}
                          onChange={(e) => setRoundOffInput(e.target.value)}
                          className="h-9 text-xs"
                        />
                      </div>
                      <label className="inline-flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-700 sm:col-span-2">
                        <input type="checkbox" checked={isRcm} onChange={(e) => setIsRcm(e.target.checked)} className="h-4 w-4 rounded border-slate-300" />
                        <span>Reverse Charge (RCM)</span>
                      </label>
                    </div>

                    {preview && (() => {
                      const fmt = (n: number) =>
                        `${n < 0 ? "-" : ""}₹${Math.abs(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      const showIgst = preview.igstTotal > 0;
                      return (
                        <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/80 p-4 text-xs">
                          <div className="flex justify-between text-slate-600">
                            <span>Gross Amount</span>
                            <span className="font-mono text-slate-900">₹{preview.taxableAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                          </div>
                          {!showIgst && (
                            <>
                              <div className="flex justify-between text-slate-600">
                                <span>SGST Value</span>
                                <span className="font-mono text-slate-900">₹{preview.sgstTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              </div>
                              <div className="flex justify-between text-slate-600">
                                <span>CGST Value</span>
                                <span className="font-mono text-slate-900">₹{preview.cgstTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              </div>
                            </>
                          )}
                          {showIgst && (
                            <div className="flex justify-between text-slate-600">
                              <span>IGST Value</span>
                              <span className="font-mono text-slate-900">₹{preview.igstTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                          )}
                          {preview.freight > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>Freight</span>
                              <span className="font-mono text-slate-900">{fmt(preview.freight)}</span>
                            </div>
                          )}
                          {preview.otherCharges > 0 && (
                            <div className="flex justify-between text-slate-600">
                              <span>Other Charges</span>
                              <span className="font-mono text-slate-900">{fmt(preview.otherCharges)}</span>
                            </div>
                          )}
                          <div className="flex justify-between text-slate-600">
                            <span>CR/DR Note</span>
                            <span className="font-mono text-slate-900">{preview.crDrNote ? fmt(preview.crDrNote) : ""}</span>
                          </div>
                          <div className="flex justify-between text-slate-600">
                            {/* "(auto)" = rounded to the nearest rupee by the system, not typed in. */}
                            <span>Round Off{manualRoundOff === null && preview.roundOff ? " (auto)" : ""}</span>
                            <span className="font-mono text-slate-900">{preview.roundOff ? fmt(preview.roundOff) : ""}</span>
                          </div>
                          <div className="border-t border-slate-200 pt-2">
                            <div className="flex justify-between text-sm font-bold text-slate-900">
                              <span>Grand Total</span>
                              <span className="font-mono">₹{preview.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                            </div>
                            <div className="mt-1 text-right text-[11px] italic text-slate-500">
                              {amountToWordsINR(preview.grandTotal)}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                </div>
              )}
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              {editId ? (
                <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")} className="h-8 text-xs">
                  Update Bill
                </Button>
              ) : (
                <>
                  <Button type="button" variant="outline" size="sm" disabled={submitting} onClick={() => saveBill("SAVE_DRAFT")} className="h-8 text-xs">
                    <FileCheck2 className="mr-1.5 h-3.5 w-3.5" /> Save Draft
                  </Button>
                  <Button type="button" size="sm" disabled={submitting} onClick={() => saveBill("POST")} className="h-8 text-xs">
                    <Send className="mr-1.5 h-3.5 w-3.5" /> Post {isSales ? "Invoice" : "Bill"}
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="text-xs text-slate-400">
            <button type="button" onClick={() => setOpen(false)} className="hover:text-slate-600 hover:underline">
              ← Back to {isSales ? "Sales Bills" : "Purchase Bills"}
            </button>
          </div>
        </div>
      )}

      {/* Quick Create Customer / Supplier Dialog */}
      <Dialog open={quickLedgerOpen} onOpenChange={setQuickLedgerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New {partyEntityLabel}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitQuickCreateLedger} className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">
                {partyEntityLabel} Name <span className="text-red-500">*</span>
              </Label>
              <Input
                required
                autoFocus
                value={quickLedgerForm.name}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, name: e.target.value.toUpperCase() }))}
                placeholder={`Enter ${partyEntityLabel.toLowerCase()} name`}
                className="h-9 text-xs uppercase"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Mobile</Label>
              <Input
                value={quickLedgerForm.mobile}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, mobile: e.target.value }))}
                placeholder="Phone number"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">City</Label>
              <Input
                value={quickLedgerForm.city}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, city: e.target.value }))}
                placeholder="City"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Email</Label>
              <Input
                type="email"
                value={quickLedgerForm.email}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, email: e.target.value }))}
                placeholder="Email address"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">GSTIN</Label>
              <Input
                value={quickLedgerForm.gstin}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                placeholder="15-char GSTIN"
                maxLength={15}
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">Address</Label>
              <Input
                value={quickLedgerForm.address}
                onChange={(e) => setQuickLedgerForm((p) => ({ ...p, address: e.target.value }))}
                placeholder="Street address"
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter className="pt-2 sm:col-span-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setQuickLedgerOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={quickLedgerSaving}>
                {quickLedgerSaving ? "Saving..." : `Create ${partyEntityLabel}`}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {/* Quick Create Item Dialog */}
      <Dialog open={quickItemOpen} onOpenChange={setQuickItemOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New Item</DialogTitle>
          </DialogHeader>
          <form onSubmit={submitQuickCreateItem} className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">
                Item Name <span className="text-red-500">*</span>
              </Label>
              <Input
                required
                autoFocus
                value={quickItemForm.name}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, name: e.target.value }))}
                placeholder="Enter item name"
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Item Code</Label>
              <Input
                value={quickItemForm.code}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, code: e.target.value }))}
                placeholder="Auto"
                className="h-9 font-mono text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">HSN Code</Label>
              <Input
                value={quickItemForm.hsnCode}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, hsnCode: e.target.value }))}
                placeholder="e.g., 8517"
                className="h-9 font-mono text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Sale Rate (₹)</Label>
              <Input
                type="number"
                min={0}
                value={quickItemForm.saleRate}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, saleRate: Number(e.target.value || 0) }))}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Purchase Rate (₹)</Label>
              <Input
                type="number"
                min={0}
                value={quickItemForm.purchaseRate}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, purchaseRate: Number(e.target.value || 0) }))}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">GST (%)</Label>
              <Input
                type="number"
                min={0}
                max={40}
                value={quickItemForm.gstPct}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, gstPct: Number(e.target.value || 0) }))}
                className="h-9 text-xs"
              />
            </div>
            <div>
              <Label className="mb-1 block text-xs">Opening Stock</Label>
              <Input
                type="number"
                min={0}
                value={quickItemForm.openingStock}
                onChange={(e) => setQuickItemForm((p) => ({ ...p, openingStock: Number(e.target.value || 0) }))}
                className="h-9 text-xs"
              />
            </div>
            <DialogFooter className="pt-2 sm:col-span-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setQuickItemOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={quickItemSaving}>
                {quickItemSaving ? "Saving..." : "Create Item"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
