"use client";

import React, { useCallback, useEffect, useState } from "react";
import type { ColumnDef } from "@tanstack/react-table";
import { ArrowLeft, ArrowRightLeft, Download, FileCheck2, Pencil, Plus, Printer, Trash2 } from "lucide-react";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { LinkFieldSelect, type LinkFieldOption } from "@/components/ui/link-field-select";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";
import { PartyLedgerForm, type CreatedPartyLedger } from "@/components/marg/party-ledger-form";

type Ledger = {
  _id: string;
  name: string;
  group: string;
  gstin?: string;
  city?: string;
  address?: string;
  mobile?: string;
};

type Item = {
  _id: string;
  code: string;
  name: string;
  hsnCode?: string;
  batchNo?: string;
  saleRate: number;
  purchaseRate: number;
  gstPct: number;
  currentStock?: number;
};

type ProformaLine = {
  itemId?: string | null;
  itemName: string;
  code?: string;
  hsnCode?: string;
  batchNo?: string;
  note?: string;
  qty: number;
  rate: number;
  discountPct?: number;
  gstPct?: number;
  amount?: number;
};

type Proforma = {
  _id: string;
  docNo: string;
  docType: "PROFORMA" | "QUOTATION";
  docDate: string;
  ledgerId: string;
  ledgerName: string;
  partyGstin?: string;
  placeOfSupply?: string;
  supplyType?: "REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED";
  isRcm?: boolean;
  freight?: number;
  otherCharges?: number;
  crDrNote?: number;
  roundOff?: number;
  items: ProformaLine[];
  taxableAmount?: number;
  discountAmount?: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  grandTotal: number;
  notes: string;
  status: "DRAFT" | "SENT" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CONVERTED";
  convertedToType: "" | "SALES" | "PURCHASE";
  convertedBillNo: string;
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
  note: string;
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

export type ProformaClientProps = {
  initialCompanyId?: string;
  initialRows?: Proforma[];
  initialTotal?: number;
  initialPageCount?: number;
};

export function ProformaClient({
  initialCompanyId = "",
  initialRows = [],
  initialTotal = 0,
  initialPageCount = 1,
}: ProformaClientProps) {
  const [rows, setRows] = useState<Proforma[]>(initialRows);
  const [total, setTotal] = useState<number>(initialTotal);
  const [pageCount, setPageCount] = useState<number>(initialPageCount);
  const [loading, setLoading] = useState(false);
  const [ledgers, setLedgers] = useState<Ledger[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams, reportTotal } = useDataTable({
    storageKey: "novacrm-marg-proforma",
    initialPageSize: 10,
  });

  const [open, setOpen] = useState(false);
  const [docTypePickerOpen, setDocTypePickerOpen] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [editStatus, setEditStatus] = useState<string>("DRAFT");
  const [docType, setDocType] = useState<"PROFORMA" | "QUOTATION">("PROFORMA");
  const [partyType, setPartyType] = useState<"CUSTOMER" | "SUPPLIER">("CUSTOMER");
  const [ledgerId, setLedgerId] = useState("");
  const [docDate, setDocDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [placeOfSupply, setPlaceOfSupply] = useState("");
  const [partyGstin, setPartyGstin] = useState("");
  const [supplyType, setSupplyType] = useState<"REGULAR" | "SEZ" | "EXPORT" | "EXEMPT" | "NIL_RATED">("REGULAR");
  const [isRcm, setIsRcm] = useState(false);
  const [freight, setFreight] = useState(0);
  const [otherCharges, setOtherCharges] = useState(0);
  const [crDrType, setCrDrType] = useState<"CR" | "DR">("CR");
  const [crDrAmount, setCrDrAmount] = useState(0);
  const [roundOffInput, setRoundOffInput] = useState("");
  const crDrNote = crDrType === "CR" ? -Math.abs(crDrAmount) : Math.abs(crDrAmount);
  const manualRoundOff =
    roundOffInput.trim() === "" || !Number.isFinite(Number(roundOffInput)) ? null : Number(roundOffInput);
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineState[]>([]);
  const [preview, setPreview] = useState<GstPreview | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Full New Party Ledger sub-view state
  const [quickLedgerOpen, setQuickLedgerOpen] = useState(false);
  const [quickLedgerInitialName, setQuickLedgerInitialName] = useState("");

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

  const isSupplier = partyType === "SUPPLIER";
  const partyEntityLabel = isSupplier ? "Supplier" : "Customer";
  const partyGroup = isSupplier ? "SUNDRY_CREDITOR" : "SUNDRY_DEBTOR";

  const filteredLedgers = ledgers.filter((l) =>
    isSupplier ? l.group === "SUNDRY_CREDITOR" : l.group === "SUNDRY_DEBTOR"
  );

  const ledgerOptions: LinkFieldOption[] = (filteredLedgers.length > 0 ? filteredLedgers : ledgers).map((l) => ({
    value: l._id,
    label: l.name,
    description: [l.city, l.gstin].filter(Boolean).join(" · ") || undefined,
    meta: {
      group: l.group === "SUNDRY_DEBTOR" ? "Customer" : "Supplier",
      mobile: l.mobile || "",
      city: l.city || "",
      gstin: l.gstin || "",
    },
  }));

  const itemOptions: LinkFieldOption[] = items.map((it) => ({
    value: it._id,
    label: it.name,
    meta: {
      code: it.code || "",
      hsnCode: it.hsnCode || "",
      stock: String(it.currentStock ?? 0),
      rate: `₹${(isSupplier ? it.purchaseRate : it.saleRate).toLocaleString()}`,
      gstPct: `${it.gstPct}%`,
    },
  }));

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setTotal(0);
      setPageCount(1);
      return;
    }
    const qs = new URLSearchParams({
      companyId: activeCompanyId,
      page: String(apiParams.page),
      limit: String(apiParams.limit),
      search: apiParams.search,
    });
    if (apiParams.sort) {
      qs.set("sort", apiParams.sort);
      qs.set("order", apiParams.order || "asc");
    }
    setLoading(true);
    try {
      const pRes = await fetch(`/api/v1/marg/proforma?${qs.toString()}`);
      const pJ = await pRes.json().catch(() => ({}));
      if (pRes.ok) {
        setRows(pJ.data || []);
        setTotal(pJ.meta?.total ?? 0);
        setPageCount(pJ.meta?.totalPages ?? 1);
        reportTotal(pJ.meta?.total ?? 0);
      }
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, apiParams, reportTotal]);

  const loadPickers = useCallback(async () => {
    if (!activeCompanyId) {
      setLedgers([]);
      setItems([]);
      return;
    }
    const [lRes, iRes] = await Promise.all([
      fetch(`/api/v1/marg/ledgers?companyId=${activeCompanyId}`),
      fetch(`/api/v1/marg/items?companyId=${activeCompanyId}`),
    ]);
    const [lJ, iJ] = await Promise.all([lRes.json(), iRes.json()]);
    if (lRes.ok) setLedgers(lJ.data || []);
    if (iRes.ok) setItems(iJ.data || []);
  }, [activeCompanyId]);

  useEffect(() => {
    // Skip redundant initial fetch if SSR already hydrated page 1 for the active company.
    if (
      activeCompanyId &&
      activeCompanyId === initialCompanyId &&
      apiParams.page === 1 &&
      apiParams.limit === 10 &&
      !apiParams.search &&
      !apiParams.sort &&
      initialRows.length > 0
    ) {
      reportTotal(initialTotal);
      return;
    }
    load();
  }, [load, activeCompanyId, initialCompanyId, apiParams, initialRows.length, initialTotal, reportTotal]);

  useEffect(() => {
    loadPickers();
  }, [loadPickers]);

  // Server-side GST calculation preview (matching Sales Bill form)
  useEffect(() => {
    const selectedLines = lines.filter((l) => Boolean(l.itemId));
    if (!open || !activeCompanyId || selectedLines.length === 0 || (editId && editStatus === "CONVERTED")) {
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
      if (party.gstin) setPartyGstin(party.gstin);
      if (party.city) setPlaceOfSupply(party.city);
    }
  };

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
                  note: x.note || "",
                  rate: isSupplier ? created.purchaseRate : created.saleRate,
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
    setQuickLedgerInitialName(initialName);
    setQuickLedgerOpen(true);
  };

  const handlePartyLedgerCreated = (created: CreatedPartyLedger) => {
    setLedgers((prev) => [created, ...prev]);
    setLedgerId(created._id);
    if (created.gstin) setPartyGstin(created.gstin);
    if (created.city) setPlaceOfSupply(created.city);
    else if (created.state) setPlaceOfSupply(created.state);
    setQuickLedgerOpen(false);
  };

  const openCreate = () => {
    setDocTypePickerOpen(true);
  };

  const startCreateWithDocType = (selectedType: "PROFORMA" | "QUOTATION") => {
    setDocTypePickerOpen(false);
    setEditId(null);
    setEditStatus("DRAFT");
    setDocType(selectedType);
    setPartyType("CUSTOMER");
    setLedgerId("");
    setDocDate(new Date().toISOString().slice(0, 10));
    setPlaceOfSupply("");
    setPartyGstin("");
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
        note: "",
        qty: 1,
        rate: 0,
        discountPct: 0,
        gstPct: 0,
      },
    ]);
    setOpen(true);
  };

  const openEdit = (r: Proforma) => {
    const existingLedger = ledgers.find((l) => l._id === r.ledgerId);
    setEditId(r._id);
    setEditStatus(r.status);
    setDocType(r.docType);
    setPartyType(existingLedger?.group === "SUNDRY_CREDITOR" ? "SUPPLIER" : "CUSTOMER");
    setLedgerId(r.ledgerId);
    setDocDate(r.docDate.slice(0, 10));
    setPlaceOfSupply(r.placeOfSupply || "");
    setPartyGstin(r.partyGstin || "");
    setSupplyType(r.supplyType || "REGULAR");
    setIsRcm(Boolean(r.isRcm));
    setFreight(Number(r.freight || 0));
    setOtherCharges(Number(r.otherCharges || 0));
    const noteVal = Number(r.crDrNote || 0);
    setCrDrType(noteVal > 0 ? "DR" : "CR");
    setCrDrAmount(Math.abs(noteVal));
    setRoundOffInput(r.roundOff !== undefined && r.roundOff !== 0 ? String(r.roundOff) : "");
    setNotes(r.notes || "");
    setLines(
      (r.items || []).map((it) => ({
        itemId: it.itemId ? String(it.itemId) : "",
        itemName: it.itemName,
        code: it.code || "",
        hsnCode: it.hsnCode || "",
        batchNo: it.batchNo || "",
        note: it.note || "",
        qty: it.qty,
        rate: it.rate,
        discountPct: it.discountPct || 0,
        gstPct: it.gstPct ?? 18,
      }))
    );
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
        note: "",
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
                note: "",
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
              rate: isSupplier ? found.purchaseRate : found.saleRate,
              gstPct: found.gstPct,
            }
          : l
      )
    );
  };

  const submit = async () => {
    const party = ledgers.find((l) => l._id === ledgerId);
    if (!party) return toast.error("Select a Customer / Party Ledger");

    setSubmitting(true);
    try {
      if (editId) {
        const res = await fetch("/api/v1/marg/proforma", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: editId,
            docType,
            docDate,
            ledgerId: party._id,
            ledgerName: party.name,
            partyGstin,
            placeOfSupply,
            supplyType,
            isRcm,
            freight,
            otherCharges,
            crDrNote,
            roundOff: manualRoundOff,
            items: editStatus !== "CONVERTED" ? lines.filter((l) => l.itemId || l.itemName) : undefined,
            notes,
          }),
        });
        if (!res.ok) return toast.error("Failed to update");
        toast.success("Temp invoice updated");
        setOpen(false);
        load();
        return;
      }

      if (!activeCompanyId) return toast.error("Please select or create a Company first");
      const validLines = lines.filter((l) => Boolean(l.itemId) || Boolean(l.itemName));
      if (validLines.length === 0) return toast.error("Add at least one item");

      const res = await fetch("/api/v1/marg/proforma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyId: activeCompanyId,
          docType,
          docDate,
          ledgerId: party._id,
          ledgerName: party.name,
          partyGstin,
          placeOfSupply,
          supplyType,
          isRcm,
          freight,
          otherCharges,
          crDrNote,
          roundOff: manualRoundOff,
          items: validLines,
          notes,
        }),
      });
      if (!res.ok) return toast.error("Failed to create");
      toast.success(`${docType === "PROFORMA" ? "Proforma Invoice" : "Quotation"} saved (Temp)`);
      setOpen(false);
      load();
    } finally {
      setSubmitting(false);
    }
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

  const printProformaInvoice = (r: Proforma) => {
    const party = ledgers.find((l) => l._id === r.ledgerId);
    const esc = (v?: string | null) =>
      String(v ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    const fmtDateIN = (d: string) => {
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return d;
      const dd = String(dt.getDate()).padStart(2, "0");
      const mm = String(dt.getMonth() + 1).padStart(2, "0");
      const yyyy = dt.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    };
    const fmt2 = (n: number) => Number(n || 0).toFixed(2);

    const isIgst = Number(r.igstTotal || 0) > 0;
    const totalQty = r.items.reduce((s, it) => s + Number(it.qty || 0), 0);

    let computedTaxable = 0;
    let computedDiscount = 0;
    let computedTax = 0;
    const slabMap = new Map<number, { taxable: number; tax: number }>();

    const itemRowsHtml = r.items
      .map((it, idx) => {
        const qty = Number(it.qty || 0);
        const rate = Number(it.rate || 0);
        const discPct = Number(it.discountPct || 0);
        const gstPct = Number(it.gstPct ?? 18);
        const base = qty * rate;
        const disc = (base * discPct) / 100;
        const taxable = base - disc;
        const tax = (taxable * gstPct) / 100;
        computedTaxable += taxable;
        computedDiscount += disc;
        computedTax += tax;

        const prevSlab = slabMap.get(gstPct) || { taxable: 0, tax: 0 };
        slabMap.set(gstPct, { taxable: prevSlab.taxable + taxable, tax: prevSlab.tax + tax });

        const noteHtml = it.note
          ? `<div style="margin-top:3px;padding-left:10px;white-space:pre-line;font-size:10.5px;line-height:1.35;">${esc(it.note)}</div>`
          : "";

        return `
          <tr>
            <td class="c" style="vertical-align:top;">${idx + 1}</td>
            <td style="vertical-align:top;">
              <div style="font-weight:600;">${esc(it.itemName)}</div>
              ${noteHtml}
            </td>
            <td class="c" style="vertical-align:top;">${esc(it.hsnCode || "")}</td>
            ${
              isIgst
                ? `<td class="r" style="vertical-align:top;">${fmt2(gstPct)}</td>`
                : `<td class="r" style="vertical-align:top;">${fmt2(gstPct / 2)}</td>
                   <td class="r" style="vertical-align:top;">${fmt2(gstPct / 2)}</td>`
            }
            <td class="r" style="vertical-align:top;">${qty}</td>
            <td class="c" style="vertical-align:top;">PCS</td>
            <td class="r" style="vertical-align:top;">${fmt2(rate)}</td>
            <td class="r" style="vertical-align:top;">${fmt2(discPct)}</td>
            <td class="r" style="vertical-align:top;">${fmt2(taxable)}</td>
          </tr>`;
      })
      .join("");

    const standardSlabs = [5, 12, 18, 28];
    const extraSlabs = Array.from(slabMap.keys()).filter((k) => !standardSlabs.includes(k) && k > 0);
    const allSlabs = [...standardSlabs, ...extraSlabs].sort((a, b) => a - b);

    const slabRowsHtml = allSlabs
      .map((pct) => {
        const s = slabMap.get(pct);
        if (!s || s.taxable <= 0) {
          return isIgst
            ? `<tr><td>${fmt2(pct)}%</td><td class="r"></td><td class="r"></td></tr>`
            : `<tr><td>${fmt2(pct)}%</td><td class="r"></td><td class="r"></td><td class="r"></td></tr>`;
        }
        return isIgst
          ? `<tr><td>${fmt2(pct)}%</td><td class="r">${fmt2(s.taxable)}</td><td class="r">${fmt2(s.tax)}</td></tr>`
          : `<tr><td>${fmt2(pct)}%</td><td class="r">${fmt2(s.taxable)}</td><td class="r">${fmt2(s.tax / 2)}</td><td class="r">${fmt2(s.tax / 2)}</td></tr>`;
      })
      .join("");

    const grossAmt = r.taxableAmount && r.taxableAmount > 0 ? r.taxableAmount : computedTaxable;
    const discAmt = r.discountAmount && r.discountAmount > 0 ? r.discountAmount : computedDiscount;
    const sgstVal = r.sgstTotal && r.sgstTotal > 0 ? r.sgstTotal : isIgst ? 0 : computedTax / 2;
    const cgstVal = r.cgstTotal && r.cgstTotal > 0 ? r.cgstTotal : isIgst ? 0 : computedTax / 2;
    const igstVal = r.igstTotal && r.igstTotal > 0 ? r.igstTotal : isIgst ? computedTax : 0;
    const addCharges = Number(r.freight || 0) + Number(r.otherCharges || 0);
    const crDrVal = Number(r.crDrNote || 0);
    const roundOffVal = Number(r.roundOff || 0);

    const titleText = r.docType === "QUOTATION" ? "QUOTATION" : "PROFORMA INVOICE";
    const companyName = activeCompany?.name || "COMPANY NAME";
    const companyAddress = activeCompany?.address || "";
    const companyEmail = activeCompany?.email || "";
    const companyPhone = activeCompany?.phone || "";
    const companyGstin = activeCompany?.gstin || "";
    const buyerAddress = [party?.address, party?.city || r.placeOfSupply].filter(Boolean).join(", ");
    const buyerPhone = party?.mobile || "";
    const buyerGstin = r.partyGstin || party?.gstin || "";
    const docDateFormatted = fmtDateIN(r.docDate);

    const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${esc(titleText)} - ${esc(r.docNo)}</title>
  <style>
    @page { size: A4; margin: 10mm; }
    * { box-sizing: border-box; }
    body { font-family: Arial, Helvetica, sans-serif; color: #000; margin: 0; padding: 12px; font-size: 11px; }
    .top-title { text-align: center; font-weight: 700; font-size: 13px; margin-bottom: 4px; letter-spacing: 0.4px; }
    .sheet { border: 1.5px solid #000; width: 100%; }
    .header-box { border-bottom: 1px solid #000; padding: 6px 10px 4px; position: relative; text-align: center; }
    .orig-tag { position: absolute; right: 8px; top: 5px; font-size: 10px; }
    .co-name { font-size: 16px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.3px; }
    .co-line { font-size: 10.5px; margin-top: 2px; }
    .co-gst { font-size: 11.5px; font-weight: 700; margin-top: 2px; }
    .meta-grid { display: flex; border-bottom: 1px solid #000; }
    .meta-left { width: 52%; border-right: 1px solid #000; padding: 6px 8px; display: flex; flex-direction: column; justify-content: space-between; min-height: 92px; }
    .meta-right { width: 48%; padding: 6px 8px; }
    .meta-row { display: flex; justify-content: space-between; margin-bottom: 3px; font-size: 10.5px; }
    .meta-row span.lbl { display: inline-block; min-width: 92px; }
    table.items { width: 100%; border-collapse: collapse; }
    table.items th { border-bottom: 1px solid #000; border-right: 1px solid #000; background: #f2f2f2; padding: 4px 5px; font-size: 10px; font-weight: 700; text-align: center; }
    table.items th:last-child, table.items td:last-child { border-right: none; }
    table.items td { border-right: 1px solid #000; padding: 5px; font-size: 10.5px; }
    table.items tbody tr.spacer td { height: 220px; }
    .c { text-align: center; }
    .r { text-align: right; }
    .summary-grid { display: flex; border-top: 1px solid #000; border-bottom: 1px solid #000; }
    .summary-left { width: 64%; border-right: 1px solid #000; padding: 6px 8px; display: flex; align-items: center; gap: 16px; }
    .summary-right { width: 36%; }
    table.slab { border-collapse: collapse; font-size: 10px; min-width: 280px; }
    table.slab th, table.slab td { border: 1px solid #000; padding: 2px 6px; }
    table.slab th { background: #f5f5f5; font-weight: 700; }
    .tot-row { display: flex; justify-content: space-between; padding: 2px 8px; font-size: 10.5px; }
    .tot-grand { display: flex; justify-content: space-between; padding: 4px 8px; font-size: 12.5px; font-weight: 700; border-top: 1px solid #000; margin-top: 2px; }
    .words-row { border-bottom: 1px solid #000; padding: 4px 8px; font-weight: 700; font-size: 10.5px; }
    .terms-row { padding: 5px 8px; min-height: 36px; border-bottom: 1px solid #000; }
    .terms-title { font-weight: 700; font-style: italic; text-decoration: underline; margin-bottom: 2px; }
    .footer-grid { display: flex; padding: 8px; min-height: 110px; }
    .footer-left { width: 60%; padding-right: 12px; }
    .footer-right { width: 40%; display: flex; flex-direction: column; justify-content: space-between; text-align: center; }
    .u-bold { font-weight: 700; font-style: italic; text-decoration: underline; margin-bottom: 3px; }
    .decl-text { font-size: 9px; line-height: 1.35; margin-bottom: 8px; }
    .bank-text { font-size: 9.5px; line-height: 1.4; }
    @media print {
      body { padding: 0; }
      .no-print { display: none; }
    }
  </style>
</head>
<body>
  <div class="top-title">${esc(titleText)}</div>
  <div class="sheet">
    <div class="header-box">
      <div class="orig-tag">Original for Buyer</div>
      <div class="co-name">${esc(companyName)}</div>
      ${companyAddress ? `<div class="co-line">${esc(companyAddress)}</div>` : ""}
      ${(companyEmail || companyPhone) ? `<div class="co-line">${companyEmail ? `E-Mail : ${esc(companyEmail)}` : ""}${companyEmail && companyPhone ? " &nbsp;|&nbsp; " : ""}${companyPhone ? `Phone : ${esc(companyPhone)}` : ""}</div>` : ""}
      ${companyGstin ? `<div class="co-gst">GSTIN : ${esc(companyGstin)}</div>` : ""}
    </div>

    <div class="meta-grid">
      <div class="meta-left">
        <div>
          <div style="font-size:9.5px;">Buyer Name</div>
          <div style="font-weight:700;font-size:11.5px;margin-top:1px;">M/s ${esc(r.ledgerName)}</div>
          ${buyerAddress ? `<div style="font-size:10.5px;margin-top:2px;">${esc(buyerAddress)}</div>` : ""}
        </div>
        <div style="margin-top:8px;font-size:10.5px;">
          ${buyerPhone ? `<div>PHONE NO. : ${esc(buyerPhone)}</div>` : ""}
          <div>GSTIN : ${esc(buyerGstin)}</div>
        </div>
      </div>
      <div class="meta-right">
        <div class="meta-row">
          <div><span class="lbl">Doc No.</span>: <strong>${esc(r.docNo)}</strong></div>
          <div>Date : <strong>${esc(docDateFormatted)}</strong></div>
        </div>
        <div class="meta-row"><div><span class="lbl">D.M. No.</span>:</div><div>Date :</div></div>
        <div class="meta-row"><div><span class="lbl">L.R. No.</span>:</div><div>Date : ${esc(docDateFormatted)}</div></div>
        <div class="meta-row"><div><span class="lbl">Delivery Through</span>:</div><div></div></div>
        <div class="meta-row"><div><span class="lbl">Transport</span>:</div><div></div></div>
      </div>
    </div>

    <table class="items">
      <thead>
        <tr>
          <th style="width:4%;">Sr.</th>
          <th style="width:${isIgst ? "42%" : "36%"};">PRODUCT</th>
          <th style="width:10%;">HSN CODE</th>
          ${isIgst ? `<th style="width:7%;">IGST%</th>` : `<th style="width:6.5%;">SGST%</th><th style="width:6.5%;">CGST%</th>`}
          <th style="width:6%;">QTY.</th>
          <th style="width:6%;">UNIT</th>
          <th style="width:9%;">RATE</th>
          <th style="width:6%;">DIS%</th>
          <th style="width:10%;">AMOUNT</th>
        </tr>
      </thead>
      <tbody>
        ${itemRowsHtml}
        <tr class="spacer">
          <td></td><td></td><td></td>${isIgst ? "<td></td>" : "<td></td><td></td>"}<td></td><td></td><td></td><td></td><td></td>
        </tr>
      </tbody>
    </table>

    <div class="summary-grid">
      <div class="summary-left">
        <div style="font-size:11px;white-space:nowrap;">Total Quantity : &nbsp;<strong>${totalQty}</strong></div>
        <table class="slab">
          <thead>
            <tr>
              <th>Class</th>
              <th></th>
              ${isIgst ? "<th>IGST</th>" : "<th>SGST</th><th>CGST</th>"}
            </tr>
            <tr>
              <th>GST %</th>
              <th>Taxable Amt.</th>
              ${isIgst ? "<th>Tax Amt</th>" : "<th>Tax Amt</th><th>Tax Amt</th>"}
            </tr>
          </thead>
          <tbody>
            ${slabRowsHtml}
          </tbody>
        </table>
      </div>
      <div class="summary-right">
        <div class="tot-row" style="font-weight:700;"><span>GROSS AMOUNT</span><span>${fmt2(grossAmt)}</span></div>
        <div class="tot-row"><span>DISCOUNT</span><span>${discAmt > 0 ? fmt2(discAmt) : ""}</span></div>
        ${
          isIgst
            ? `<div class="tot-row"><span>IGST Value</span><span>${fmt2(igstVal)}</span></div>`
            : `<div class="tot-row"><span>SGST Value</span><span>${fmt2(sgstVal)}</span></div>
               <div class="tot-row"><span>CGST Value</span><span>${fmt2(cgstVal)}</span></div>`
        }
        <div class="tot-row"><span>CR/DR NOTE</span><span>${crDrVal !== 0 ? fmt2(crDrVal) : ""}</span></div>
        <div class="tot-row"><span>Add</span><span>${addCharges > 0 ? fmt2(addCharges) : ""}</span></div>
        <div class="tot-row"><span>ROUND OFF</span><span>${roundOffVal !== 0 ? fmt2(roundOffVal) : ""}</span></div>
        <div class="tot-grand"><span>GRAND TOTAL</span><span>${fmt2(r.grandTotal)}</span></div>
      </div>
    </div>

    <div class="words-row">Rs. ${esc(amountToWordsINR(r.grandTotal).replace(/^Rupees\s+/i, ""))}</div>

    <div class="terms-row">
      <div class="terms-title">Terms &amp; Conditions</div>
      ${r.notes ? `<div style="font-size:10px;white-space:pre-line;">${esc(r.notes)}</div>` : ""}
    </div>

    <div class="footer-grid">
      <div class="footer-left">
        <div class="u-bold">Declaration</div>
        <div class="decl-text">
          # I/We declare that this invoice shows actual price of the goods described and that all particulars are true and correct.<br/>
          # Error and Omission in this invoice shall be Subject to Jurisdiction.
        </div>
        <div class="u-bold">Company's Bank Details</div>
        <div class="bank-text"></div>
      </div>
      <div class="footer-right">
        <div style="font-weight:700;font-size:11px;">For ${esc(companyName.toUpperCase())}</div>
        <div style="font-weight:700;font-size:11px;">Authorised signatory</div>
      </div>
    </div>
  </div>
  <script>
    window.onload = function () { window.print(); };
  </script>
</body>
</html>`;

    const win = window.open("", "_blank", "width=900,height=1000");
    if (!win) {
      toast.error("Please allow popups to print the invoice");
      return;
    }
    win.document.open();
    win.document.write(html);
    win.document.close();
  };

  const downloadProformaPdf = (r: Proforma) => {
    const party = ledgers.find((l) => l._id === r.ledgerId);
    const fmtDateIN = (d: string) => {
      const dt = new Date(d);
      if (Number.isNaN(dt.getTime())) return d;
      const dd = String(dt.getDate()).padStart(2, "0");
      const mm = String(dt.getMonth() + 1).padStart(2, "0");
      const yyyy = dt.getFullYear();
      return `${dd}/${mm}/${yyyy}`;
    };
    const fmt2 = (n: number) => Number(n || 0).toFixed(2);
    const isIgst = Number(r.igstTotal || 0) > 0;
    const totalQty = r.items.reduce((s, it) => s + Number(it.qty || 0), 0);

    let computedTaxable = 0;
    let computedDiscount = 0;
    let computedTax = 0;
    const slabMap = new Map<number, { taxable: number; tax: number }>();

    const bodyRows = r.items.map((it, idx) => {
      const qty = Number(it.qty || 0);
      const rate = Number(it.rate || 0);
      const discPct = Number(it.discountPct || 0);
      const gstPct = Number(it.gstPct ?? 18);
      const base = qty * rate;
      const disc = (base * discPct) / 100;
      const taxable = base - disc;
      const tax = (taxable * gstPct) / 100;
      computedTaxable += taxable;
      computedDiscount += disc;
      computedTax += tax;

      const prevSlab = slabMap.get(gstPct) || { taxable: 0, tax: 0 };
      slabMap.set(gstPct, { taxable: prevSlab.taxable + taxable, tax: prevSlab.tax + tax });

      const productCell = it.note?.trim() ? `${it.itemName}\n${it.note.trim()}` : it.itemName;
      return isIgst
        ? [String(idx + 1), productCell, it.hsnCode || "", fmt2(gstPct), String(qty), "PCS", fmt2(rate), fmt2(discPct), fmt2(taxable)]
        : [
            String(idx + 1),
            productCell,
            it.hsnCode || "",
            fmt2(gstPct / 2),
            fmt2(gstPct / 2),
            String(qty),
            "PCS",
            fmt2(rate),
            fmt2(discPct),
            fmt2(taxable),
          ];
    });

    const grossAmt = r.taxableAmount && r.taxableAmount > 0 ? r.taxableAmount : computedTaxable;
    const discAmt = r.discountAmount && r.discountAmount > 0 ? r.discountAmount : computedDiscount;
    const sgstVal = r.sgstTotal && r.sgstTotal > 0 ? r.sgstTotal : isIgst ? 0 : computedTax / 2;
    const cgstVal = r.cgstTotal && r.cgstTotal > 0 ? r.cgstTotal : isIgst ? 0 : computedTax / 2;
    const igstVal = r.igstTotal && r.igstTotal > 0 ? r.igstTotal : isIgst ? computedTax : 0;
    const addCharges = Number(r.freight || 0) + Number(r.otherCharges || 0);
    const crDrVal = Number(r.crDrNote || 0);
    const roundOffVal = Number(r.roundOff || 0);

    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const titleText = r.docType === "QUOTATION" ? "QUOTATION" : "PROFORMA INVOICE";
    const companyName = activeCompany?.name || "COMPANY NAME";
    const companyAddress = activeCompany?.address || "";
    const companyGstin = activeCompany?.gstin || "";
    const buyerAddress = [party?.address, party?.city || r.placeOfSupply].filter(Boolean).join(", ");
    const buyerGstin = r.partyGstin || party?.gstin || "";

    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text(titleText, 105, 11, { align: "center" });

    doc.setDrawColor(0);
    doc.setLineWidth(0.35);
    doc.rect(10, 14, 190, 270);

    // Company header
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text("Original for Buyer", 198, 18, { align: "right" });
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text(companyName.toUpperCase(), 105, 21, { align: "center" });
    doc.setFontSize(8.5);
    doc.setFont("helvetica", "normal");
    let hdrY = 26;
    if (companyAddress) {
      doc.text(companyAddress, 105, hdrY, { align: "center" });
      hdrY += 4;
    }
    const contactLine = [activeCompany?.email ? `E-Mail : ${activeCompany.email}` : "", activeCompany?.phone ? `Phone : ${activeCompany.phone}` : ""]
      .filter(Boolean)
      .join(" | ");
    if (contactLine) {
      doc.text(contactLine, 105, hdrY, { align: "center" });
      hdrY += 4;
    }
    if (companyGstin) {
      doc.setFont("helvetica", "bold");
      doc.text(`GSTIN : ${companyGstin}`, 105, hdrY, { align: "center" });
      hdrY += 3;
    }
    doc.line(10, hdrY, 200, hdrY);

    // Buyer & Doc metadata
    const metaTop = hdrY;
    const metaHeight = 24;
    doc.line(108, metaTop, 108, metaTop + metaHeight);
    doc.line(10, metaTop + metaHeight, 200, metaTop + metaHeight);

    doc.setFontSize(7.5);
    doc.setFont("helvetica", "normal");
    doc.text("Buyer Name", 12, metaTop + 4);
    doc.setFontSize(9.5);
    doc.setFont("helvetica", "bold");
    doc.text(`M/s ${r.ledgerName}`, 12, metaTop + 8.5);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    if (buyerAddress) doc.text(buyerAddress.slice(0, 58), 12, metaTop + 13);
    if (party?.mobile) doc.text(`PHONE NO. : ${party.mobile}`, 12, metaTop + 18);
    doc.text(`GSTIN : ${buyerGstin}`, 12, metaTop + 22);

    doc.text(`Doc No. : ${r.docNo}`, 111, metaTop + 5);
    doc.text(`Date : ${fmtDateIN(r.docDate)}`, 165, metaTop + 5);
    doc.text(`Place of Supply : ${r.placeOfSupply || "-"}`, 111, metaTop + 11);
    doc.text(`Supply Type : ${r.supplyType || "REGULAR"}`, 111, metaTop + 17);

    autoTable(doc, {
      startY: metaTop + metaHeight,
      margin: { left: 10, right: 10 },
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 1.8, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: [0, 0, 0] },
      headStyles: { fillColor: [242, 242, 242], textColor: [0, 0, 0], fontStyle: "bold", halign: "center" },
      head: [
        isIgst
          ? ["Sr.", "PRODUCT", "HSN", "IGST%", "QTY.", "UNIT", "RATE", "DIS%", "AMOUNT"]
          : ["Sr.", "PRODUCT", "HSN", "SGST%", "CGST%", "QTY.", "UNIT", "RATE", "DIS%", "AMOUNT"],
      ],
      body: bodyRows,
      columnStyles: isIgst
        ? {
            0: { halign: "center", cellWidth: 9 },
            1: { cellWidth: 75 },
            2: { halign: "center", cellWidth: 20 },
            3: { halign: "right", cellWidth: 14 },
            4: { halign: "right", cellWidth: 12 },
            5: { halign: "center", cellWidth: 12 },
            6: { halign: "right", cellWidth: 18 },
            7: { halign: "right", cellWidth: 12 },
            8: { halign: "right", cellWidth: 18 },
          }
        : {
            0: { halign: "center", cellWidth: 9 },
            1: { cellWidth: 67 },
            2: { halign: "center", cellWidth: 18 },
            3: { halign: "right", cellWidth: 13 },
            4: { halign: "right", cellWidth: 13 },
            5: { halign: "right", cellWidth: 11 },
            6: { halign: "center", cellWidth: 11 },
            7: { halign: "right", cellWidth: 18 },
            8: { halign: "right", cellWidth: 12 },
            9: { halign: "right", cellWidth: 18 },
          },
    });

    const tableEndY = (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY || 140;
    const sumTop = Math.max(tableEndY, 175);
    doc.line(10, sumTop, 200, sumTop);
    doc.line(128, sumTop, 128, sumTop + 38);

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.text(`Total Quantity : ${totalQty}`, 13, sumTop + 6);

    const slabRows = [5, 12, 18, 28].map((pct) => {
      const s = slabMap.get(pct);
      if (!s || s.taxable <= 0) return isIgst ? [`${fmt2(pct)}%`, "", ""] : [`${fmt2(pct)}%`, "", "", ""];
      return isIgst
        ? [`${fmt2(pct)}%`, fmt2(s.taxable), fmt2(s.tax)]
        : [`${fmt2(pct)}%`, fmt2(s.taxable), fmt2(s.tax / 2), fmt2(s.tax / 2)];
    });

    autoTable(doc, {
      startY: sumTop + 9,
      margin: { left: 13, right: 76 },
      theme: "grid",
      styles: { fontSize: 7.5, cellPadding: 1.2, lineColor: [0, 0, 0], lineWidth: 0.2, textColor: [0, 0, 0] },
      headStyles: { fillColor: [245, 245, 245], textColor: [0, 0, 0], fontStyle: "bold" },
      head: [isIgst ? ["GST %", "Taxable Amt.", "IGST Amt"] : ["GST %", "Taxable Amt.", "SGST Amt", "CGST Amt"]],
      body: slabRows,
    });

    let ty = sumTop + 5;
    const addTot = (label: string, val: string, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(bold ? 9.5 : 8);
      doc.text(label, 131, ty);
      doc.text(val, 198, ty, { align: "right" });
      ty += 4.5;
    };
    addTot("GROSS AMOUNT", fmt2(grossAmt), true);
    addTot("DISCOUNT", discAmt > 0 ? fmt2(discAmt) : "");
    if (isIgst) {
      addTot("IGST Value", fmt2(igstVal));
    } else {
      addTot("SGST Value", fmt2(sgstVal));
      addTot("CGST Value", fmt2(cgstVal));
    }
    addTot("CR/DR NOTE", crDrVal !== 0 ? fmt2(crDrVal) : "");
    addTot("Add", addCharges > 0 ? fmt2(addCharges) : "");
    addTot("ROUND OFF", roundOffVal !== 0 ? fmt2(roundOffVal) : "");
    doc.line(128, sumTop + 32, 200, sumTop + 32);
    ty = sumTop + 36.5;
    addTot("GRAND TOTAL", fmt2(r.grandTotal), true);

    const wordsY = sumTop + 38;
    doc.line(10, wordsY, 200, wordsY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`Rs. ${amountToWordsINR(r.grandTotal).replace(/^Rupees\s+/i, "")}`, 12, wordsY + 5);
    doc.line(10, wordsY + 7.5, 200, wordsY + 7.5);

    doc.setFontSize(8);
    doc.text("Terms & Conditions", 12, wordsY + 12);
    doc.setFont("helvetica", "normal");
    if (r.notes) doc.text(r.notes.slice(0, 120), 12, wordsY + 16.5);
    doc.line(10, wordsY + 21, 200, wordsY + 21);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("Declaration", 12, wordsY + 26);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.text("I/We declare that this invoice shows actual price of the goods described and that all particulars are true and correct.", 12, wordsY + 30);
    doc.text("Error and Omission in this invoice shall be Subject to Jurisdiction.", 12, wordsY + 33.5);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`For ${companyName.toUpperCase()}`, 164, wordsY + 27, { align: "center" });
    doc.text("Authorised signatory", 164, wordsY + 46, { align: "center" });

    doc.save(`${r.docNo}.pdf`);
  };

  const columns: ColumnDef<Proforma>[] = [
    {
      id: "docNo",
      accessorKey: "docNo",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Doc #" />,
      cell: ({ row: { original: r } }) => <span className="font-mono text-xs">{r.docNo}</span>,
    },
    {
      id: "docType",
      accessorKey: "docType",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Type" />,
      cell: ({ row: { original: r } }) => (
        <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px]">{r.docType}</span>
      ),
    },
    {
      id: "docDate",
      accessorKey: "docDate",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Date" />,
      cell: ({ row: { original: r } }) => (
        <span className="whitespace-nowrap text-xs">{new Date(r.docDate).toLocaleDateString()}</span>
      ),
    },
    {
      id: "ledgerName",
      accessorKey: "ledgerName",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Party" />,
      cell: ({ row: { original: r } }) => (
        <span className="font-medium text-slate-900">{r.ledgerName}</span>
      ),
    },
    {
      id: "items",
      header: "Items",
      cell: ({ row: { original: r } }) => (
        <span className="text-slate-500">
          {r.items.map((x) => `${x.itemName}×${x.qty}${x.note ? ` (${x.note})` : ""}`).join(", ")}
        </span>
      ),
    },
    {
      id: "grandTotal",
      accessorKey: "grandTotal",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Total" />,
      cell: ({ row: { original: r } }) => (
        <span className="font-mono font-semibold">₹{r.grandTotal.toLocaleString()}</span>
      ),
    },
    {
      id: "status",
      accessorKey: "status",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Status" />,
      cell: ({ row: { original: r } }) =>
        r.status === "CONVERTED" ? (
          <span className="rounded border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
            {r.convertedToType} · {r.convertedBillNo}
          </span>
        ) : (
          <span className="rounded border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700">
            TEMP ({r.status})
          </span>
        ),
    },
    {
      id: "actions",
      enableHiding: false,
      header: () => <div className="text-right">Actions &amp; Convert</div>,
      cell: ({ row: { original: r } }) => (
        <div className="flex flex-wrap justify-end gap-1.5">
          {r.status !== "CONVERTED" && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-7 border-blue-200 px-2 text-[11px] text-blue-700 hover:bg-blue-50"
                onClick={() => convertBill(r._id, "SALES")}
              >
                <ArrowRightLeft className="mr-1 h-3 w-3" /> To Sales
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-7 border-purple-200 px-2 text-[11px] text-purple-700 hover:bg-purple-50"
                onClick={() => convertBill(r._id, "PURCHASE")}
              >
                <ArrowRightLeft className="mr-1 h-3 w-3" /> To Purchase
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" className="h-7 px-2" title="Print Invoice" aria-label="Print Invoice" onClick={() => printProformaInvoice(r)}>
            <Printer className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="h-7 px-2" title="Download PDF" aria-label="Download PDF" onClick={() => downloadProformaPdf(r)}>
            <Download className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="h-7 px-2" title="Edit" onClick={() => openEdit(r)}>
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}>
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {quickLedgerOpen && activeCompanyId ? (
        <PartyLedgerForm
          companyId={activeCompanyId}
          companyState={activeCompany?.state}
          group={partyGroup}
          initialName={quickLedgerInitialName}
          backLabel={`Back to ${docType === "PROFORMA" ? "Proforma Invoice" : "Quotation"}`}
          onCancel={() => setQuickLedgerOpen(false)}
          onCreated={handlePartyLedgerCreated}
        />
      ) : !open ? (
        <>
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

          <DataTable
            columns={columns}
            data={rows}
            totalCount={total}
            pageCount={pageCount}
            isLoading={loading && rows.length === 0}
            pagination={pagination}
            onPaginationChange={setPagination}
            sorting={sorting}
            onSortingChange={setSorting}
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search doc #, party, GSTIN, items..."
            ariaLabel="Proforma and quotation table"
            storageKey="novacrm-marg-proforma-columns"
            allowAllRows
          />
        </>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Full-page Header (matching Sales Bill Form) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 px-2.5">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {editId
                    ? `Edit ${docType === "PROFORMA" ? "Proforma Invoice" : "Quotation"}`
                    : `New ${docType === "PROFORMA" ? "Proforma Invoice" : "Quotation"}`}
                </h1>
                <p className="text-xs text-slate-500">
                  Enter {partyEntityLabel.toLowerCase()} details, GST invoice lines, and charges for a temporary{" "}
                  {docType === "PROFORMA" ? "proforma invoice" : "quotation"}.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={submitting} onClick={submit}>
                <FileCheck2 className="mr-1.5 h-3.5 w-3.5" />
                {editId ? "Update Temp Invoice" : "Save Temp Invoice"}
              </Button>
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
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <Label className="block text-xs">
                        {partyEntityLabel} <span className="text-red-500">*</span>
                      </Label>
                      <div className="inline-flex rounded-md border border-slate-200 bg-slate-50 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => {
                            if (partyType !== "CUSTOMER") {
                              setPartyType("CUSTOMER");
                              setLedgerId("");
                              setPartyGstin("");
                              setPlaceOfSupply("");
                            }
                          }}
                          className={`rounded px-2 py-0.5 font-medium transition ${
                            !isSupplier ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          Customer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (partyType !== "SUPPLIER") {
                              setPartyType("SUPPLIER");
                              setLedgerId("");
                              setPartyGstin("");
                              setPlaceOfSupply("");
                            }
                          }}
                          className={`rounded px-2 py-0.5 font-medium transition ${
                            isSupplier ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                          }`}
                        >
                          Supplier
                        </button>
                      </div>
                    </div>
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
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Bill Date</Label>
                    <Input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} className="h-9 text-xs" />
                  </div>
                  <div>
                    <Label className="mb-1.5 block text-xs">Place of Supply</Label>
                    <Input
                      placeholder="e.g. 27-Maharashtra"
                      value={placeOfSupply}
                      onChange={(e) => setPlaceOfSupply(e.target.value)}
                      className="h-9 text-xs"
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
                  <div>
                    <Label className="mb-1.5 block text-xs">Doc Type</Label>
                    <select
                      value={docType}
                      onChange={(e) => setDocType(e.target.value as "PROFORMA" | "QUOTATION")}
                      className="h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <option value="PROFORMA">Proforma Invoice</option>
                      <option value="QUOTATION">Quotation</option>
                    </select>
                  </div>
                  <div className="md:col-span-3">
                    <Label className="mb-1.5 block text-xs">Notes</Label>
                    <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional invoice notes" className="h-9 text-xs" />
                  </div>
                </div>
              </div>

              {/* Section 2: Item Lines */}
              {(!editId || editStatus !== "CONVERTED") && (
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
                                  <div className="space-y-1.5">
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
                                    {(l.itemId || l.note) && (
                                      <Input
                                        type="text"
                                        placeholder="Note for this item (optional)..."
                                        value={l.note}
                                        onChange={(e) =>
                                          setLines((p) =>
                                            p.map((x, i) => (i === idx ? { ...x, note: e.target.value } : x))
                                          )
                                        }
                                        className="h-7.5 text-[11px] text-slate-700 placeholder:text-slate-400"
                                      />
                                    )}
                                  </div>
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
              <Button type="button" size="sm" disabled={submitting} onClick={submit} className="h-8 text-xs">
                <FileCheck2 className="mr-1.5 h-3.5 w-3.5" />
                {editId ? "Update Temp Invoice" : "Save Temp Invoice"}
              </Button>
            </div>
          </div>

          <div className="text-xs text-slate-400">
            <button type="button" onClick={() => setOpen(false)} className="hover:text-slate-600 hover:underline">
              ← Back to Proforma / Quotation
            </button>
          </div>
        </div>
      )}

      {/* Step 1: Select Doc Type Dialog */}
      <Dialog open={docTypePickerOpen} onOpenChange={setDocTypePickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Select Document Type</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Choose what type of temporary document you want to create:
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => startCreateWithDocType("PROFORMA")}
              className="flex flex-col items-start gap-1 rounded-lg border border-slate-200 bg-white p-4 text-left transition hover:border-blue-500 hover:bg-blue-50/40"
            >
              <span className="text-sm font-semibold text-slate-900">Proforma Invoice</span>
              <span className="text-[11px] text-slate-500">
                Preliminary invoice before final Sales or Purchase billing.
              </span>
            </button>
            <button
              type="button"
              onClick={() => startCreateWithDocType("QUOTATION")}
              className="flex flex-col items-start gap-1 rounded-lg border border-slate-200 bg-white p-4 text-left transition hover:border-blue-500 hover:bg-blue-50/40"
            >
              <span className="text-sm font-semibold text-slate-900">Quotation</span>
              <span className="text-[11px] text-slate-500">
                Price estimate / quote to share with a Customer or Supplier.
              </span>
            </button>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setDocTypePickerOpen(false)}>
              Cancel
            </Button>
          </DialogFooter>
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
