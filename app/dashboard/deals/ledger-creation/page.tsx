"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, BookOpen, FilterX, Lock, Pencil, Plus, Save, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { DataTableColumnFilter, type ColumnFilterOption } from "@/components/ui/data-table-column-filter";
import { useDataTable } from "@/hooks/use-data-table";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ActiveCompanyBar, useActiveMargCompany } from "@/components/marg/active-company-bar";
import { GSTIN_REGEX, INDIAN_STATES } from "@/lib/company/profile";
import { SearchableSelect, type SearchableOption } from "@/components/company/searchable-select";

type Group = "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR";
type GstHeading = "LOCAL" | "CENTRAL" | "EXPORT" | "EXEMPT";
type LedgerType = "REGISTERED" | "UNREGISTERED" | "COMPOSITION" | "CONSUMER" | "SEZ" | "OVERSEAS";

type Ledger = {
  _id: string;
  name: string;
  group: Group;
  mobile: string;
  email: string;
  gstin: string;
  address: string;
  city: string;
  creditLimit: number;
  openingBalance?: number;
  openingType?: "DR" | "CR";
  balancingMethod?: "BILL_BY_BILL" | "ON_ACCOUNT";
  mailTo?: string;
  pinCode?: string;
  state?: string;
  country?: string;
  website?: string;
  contactPerson?: string;
  designation?: string;
  phoneOffice?: string;
  phoneResidence?: string;
  fax?: string;
  gstHeading?: GstHeading;
  ledgerType?: LedgerType;
  gstinDate?: string | null;
  pan?: string;
  regNo?: string;
  regNoExpiry?: string | null;
  ledgerDate?: string | null;
  isHidden?: boolean;
};

const today = () => new Date().toISOString().slice(0, 10);
const toDateInput = (v?: string | null) => (v ? new Date(v).toISOString().slice(0, 10) : "");

const EMPTY = {
  name: "",
  city: "",
  group: "SUNDRY_DEBTOR" as Group,
  balancingMethod: "BILL_BY_BILL" as "BILL_BY_BILL" | "ON_ACCOUNT",
  openingBalance: "",
  openingType: "DR" as "DR" | "CR",
  creditLimit: "",
  ledgerDate: today(),
  mailTo: "",
  address: "",
  pinCode: "",
  state: "",
  country: "India",
  email: "",
  website: "",
  contactPerson: "",
  designation: "",
  phoneOffice: "",
  phoneResidence: "",
  mobile: "",
  fax: "",
  gstHeading: "LOCAL" as GstHeading,
  ledgerType: "UNREGISTERED" as LedgerType,
  gstin: "",
  gstinDate: "",
  pan: "",
  regNo: "",
  regNoExpiry: "",
  isHidden: false,
};
type LedgerForm = typeof EMPTY;

const GST_HEADINGS: { value: GstHeading; label: string }[] = [
  { value: "LOCAL", label: "Local (CGST + SGST)" },
  { value: "CENTRAL", label: "Central / Inter-state (IGST)" },
  { value: "EXPORT", label: "Export / Out of India" },
  { value: "EXEMPT", label: "Exempt" },
];
const LEDGER_TYPES: { value: LedgerType; label: string }[] = [
  { value: "REGISTERED", label: "Registered" },
  { value: "UNREGISTERED", label: "Unregistered" },
  { value: "COMPOSITION", label: "Composition" },
  { value: "CONSUMER", label: "Consumer" },
  { value: "SEZ", label: "SEZ" },
  { value: "OVERSEAS", label: "Overseas" },
];

const GST_HEADING_LABELS: Record<string, string> = Object.fromEntries(GST_HEADINGS.map((h) => [h.value, h.label]));
const LEDGER_TYPE_LABELS: Record<string, string> = Object.fromEntries(LEDGER_TYPES.map((t) => [t.value, t.label]));
const stateLabel = (name: string) => {
  const st = INDIAN_STATES.find((x) => x.name === name);
  return st ? `${st.code}-${st.name.toUpperCase()}` : name;
};
const fmtDate = (v: string) => new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "2-digit", year: "numeric" });
const inr = (n: number) => `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** How a ledger shows in columns whose stored value may be missing on older records. */
const FILTER_VALUE: Record<string, (r: Ledger) => string> = {
  group: (r) => r.group,
  city: (r) => (r.city || "").trim().toUpperCase(),
  state: (r) => r.state || "",
  ledgerType: (r) => r.ledgerType || (r.gstin ? "REGISTERED" : "UNREGISTERED"),
  gstHeading: (r) => r.gstHeading || "LOCAL",
  regNo: (r) => (r.regNo || "").trim().toUpperCase(),
  balancing: (r) => r.balancingMethod || "BILL_BY_BILL",
  opening: (r) => (r.openingBalance ? r.openingType || "DR" : "NONE"),
  hidden: (r) => (r.isHidden ? "YES" : "NO"),
};

/** Turn the server's distinct values for a column into funnel options. */
function toOptions(values: string[] | undefined, label: (value: string) => string = (v) => v): ColumnFilterOption[] {
  return (values || []).map((v) => ({ value: v, label: v ? label(v) : "(Blank)" }));
}

const headCls = "text-center text-xs font-semibold text-slate-700 whitespace-nowrap";
const dash = <span className="text-slate-400">—</span>;

const STATE_OPTIONS: SearchableOption[] = INDIAN_STATES.map((st) => ({ value: st.name, label: `${st.code}-${st.name.toUpperCase()}` }));

const digitsOnly = (v: string) => v.replace(/\D/g, "");

const stateByCode = (code: string) => INDIAN_STATES.find((s) => s.code === code)?.name || "";
const normalizeStateName = (raw?: string): string => {
  const s = (raw || "").trim();
  if (!s) return "";
  const lower = s.toLowerCase();
  const byExact = INDIAN_STATES.find((st) => st.name.toLowerCase() === lower);
  if (byExact) return byExact.name;
  const codeMatch = s.match(/^(\d{2})(?:\s*[-:]\s*.*)?$/);
  if (codeMatch) return stateByCode(codeMatch[1]) || s;
  const bySubstring = INDIAN_STATES.find((st) => lower.includes(st.name.toLowerCase()));
  if (bySubstring) return bySubstring.name;
  return s;
};
const sameState = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({ label, required, className, children }: { label: string; required?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block text-xs">
        {label} {required && <span className="text-red-500">*</span>}
      </Label>
      {children}
    </div>
  );
}

export default function MargLedgerCreationPage() {
  // Sibling route for the statement page; works under both /company-workspace/[id]/ and /dashboard/deals/.
  const pathname = usePathname();
  const statementBase = pathname.replace(/\/ledger-creation\/?$/, "/ledger-listing");
  const [rows, setRows] = useState<Ledger[]>([]);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [groupPickerOpen, setGroupPickerOpen] = useState(false);
  // Search (debounced), sorting and paging state; the server does the actual work.
  const { pagination, setPagination, sorting, setSorting, search, setSearch, apiParams, reportTotal } = useDataTable({
    storageKey: "novacrm-marg-ledgers",
    initialPageSize: 10,
  });
  const [colFilters, setColFilters] = useState<Record<string, string[]>>({});
  const [total, setTotal] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [facets, setFacets] = useState<Record<string, string[]>>({});
  const [loading, setLoading] = useState(false);

  const toFirstPage = () => setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 }));
  const setColFilter = (key: string, values: string[]) => {
    setColFilters((f) => ({ ...f, [key]: values }));
    toFirstPage();
  };
  const activeFilterCount = Object.values(colFilters).filter((v) => v.length > 0).length;

  const { companies, activeCompanyId, activeCompany, setActiveCompanyId } = useActiveMargCompany();

  const set = <K extends keyof LedgerForm>(key: K, value: LedgerForm[K]) => setForm((f) => ({ ...f, [key]: value }));

  // GST heading follows the party's state vs the company's state (falling back to structuredAddress or GSTIN prefix).
  const companyState =
    normalizeStateName(activeCompany?.state) ||
    normalizeStateName(activeCompany?.structuredAddress?.state) ||
    (activeCompany?.structuredAddress?.stateCode ? stateByCode(activeCompany.structuredAddress.stateCode) : "") ||
    (activeCompany?.gstin && activeCompany.gstin.length >= 2 ? stateByCode(activeCompany.gstin.slice(0, 2)) : "");
  const headingFor = useCallback(
    (state: string): GstHeading => {
      const partyState = normalizeStateName(state);
      if (!partyState || !companyState) return "LOCAL";
      return sameState(partyState, companyState) ? "LOCAL" : "CENTRAL";
    },
    [companyState]
  );

  // Keep GST heading in sync if activeCompany finishes loading after the user enters a state/GSTIN.
  useEffect(() => {
    if (!open || editId) return;
    const derivedState = GSTIN_REGEX.test(form.gstin) ? stateByCode(form.gstin.slice(0, 2)) || form.state : form.state;
    if (!derivedState) return;
    const expected = headingFor(derivedState);
    setForm((f) => (f.gstHeading === expected || f.gstHeading === "EXPORT" || f.gstHeading === "EXEMPT" ? f : { ...f, gstHeading: expected }));
  }, [open, editId, companyState, form.state, form.gstin, headingFor]);

  const onStateChange = (state: string) => setForm((f) => ({ ...f, state, gstHeading: headingFor(state) }));
  // A valid GSTIN fills state, PAN and marks the party as registered.
  const onGstinChange = (raw: string) => {
    const gstin = raw.toUpperCase();
    setForm((f) => {
      if (!GSTIN_REGEX.test(gstin)) return { ...f, gstin };
      const state = stateByCode(gstin.slice(0, 2)) || f.state;
      return {
        ...f,
        gstin,
        state,
        pan: f.pan || gstin.slice(2, 12),
        ledgerType: f.ledgerType === "UNREGISTERED" || f.ledgerType === "CONSUMER" ? "REGISTERED" : f.ledgerType,
        gstHeading: headingFor(state),
      };
    });
  };

  const load = useCallback(async () => {
    if (!activeCompanyId) {
      setRows([]);
      setTotal(0);
      setFacets({});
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
    for (const [key, values] of Object.entries(colFilters)) for (const v of values) qs.append(key, v);

    setLoading(true);
    try {
      const res = await fetch(`/api/v1/marg/ledgers?${qs.toString()}`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return toast.error(json.error || "Failed to load ledgers");
      setRows(json.data || []);
      setTotal(json.meta?.total ?? 0);
      setPageCount(json.meta?.totalPages ?? 1);
      setFacets(json.facets || {});
      reportTotal(json.meta?.total ?? 0);
    } finally {
      setLoading(false);
    }
  }, [activeCompanyId, apiParams, colFilters, reportTotal]);

  useEffect(() => {
    load();
  }, [load]);

  // Add Ledger first asks which group the party belongs to, then opens the form with it set.
  const openCreate = () => setGroupPickerOpen(true);

  const startCreate = (group: Group) => {
    setGroupPickerOpen(false);
    setEditId(null);
    // Customers normally open with a debit balance, suppliers with a credit balance.
    setForm({ ...EMPTY, group, openingType: group === "SUNDRY_CREDITOR" ? "CR" : "DR" });
    setOpen(true);
  };

  const openEdit = (r: Ledger) => {
    setEditId(r._id);
    setForm({
      ...EMPTY,
      name: r.name,
      city: r.city || "",
      group: r.group,
      balancingMethod: r.balancingMethod || "BILL_BY_BILL",
      openingBalance: r.openingBalance ? String(r.openingBalance) : "",
      openingType: r.group === "SUNDRY_CREDITOR" ? "CR" : "DR",
      creditLimit: r.creditLimit ? String(r.creditLimit) : "",
      ledgerDate: toDateInput(r.ledgerDate) || today(),
      mailTo: r.mailTo || "",
      address: r.address || "",
      pinCode: r.pinCode || "",
      state: r.state || "",
      country: "India",
      email: r.email || "",
      website: r.website || "",
      contactPerson: r.contactPerson || "",
      designation: r.designation || "",
      phoneOffice: r.phoneOffice || "",
      phoneResidence: r.phoneResidence || "",
      mobile: r.mobile || "",
      fax: r.fax || "",
      gstHeading: r.gstHeading || "LOCAL",
      ledgerType: r.ledgerType || (r.gstin ? "REGISTERED" : "UNREGISTERED"),
      gstin: r.gstin || "",
      gstinDate: toDateInput(r.gstinDate),
      pan: r.pan || "",
      regNo: r.regNo || "",
      regNoExpiry: toDateInput(r.regNoExpiry),
      isHidden: Boolean(r.isHidden),
    });
    setOpen(true);
  };

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!activeCompanyId) return toast.error("Please select or create a Company first");
    if (!form.name.trim()) return toast.error("Ledger name is required");
    if (form.gstin && !GSTIN_REGEX.test(form.gstin)) return toast.error("Enter a valid 15-character GSTIN");
    if (form.mobile && form.mobile.length !== 10) return toast.error("Mobile number must be 10 digits");
    if (form.ledgerType === "REGISTERED" && !form.gstin) return toast.error("GSTIN is required for a registered ledger");
    setSubmitting(true);
    try {
      const payload = {
        ...form,
        creditLimit: Number(form.creditLimit || 0),
        openingBalance: Number(form.openingBalance || 0),
      };
      const res = await fetch("/api/v1/marg/ledgers", {
        method: editId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(editId ? { id: editId, ...payload } : { ...payload, companyId: activeCompanyId }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        return toast.error(json.error || "Failed to save ledger");
      }
      toast.success(editId ? "Ledger updated" : "Party ledger created");
      setOpen(false);
      setForm(EMPTY);
      setEditId(null);
      load();
    } finally {
      setSubmitting(false);
    }
  };

  const remove = async (id: string) => {
    const res = await fetch(`/api/v1/marg/ledgers?id=${id}`, { method: "DELETE" });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return toast.error(json.error || "Failed to delete ledger");
    }
    toast.success("Ledger deleted");
    load();
  };

  const filterHeader = (title: string, key: string, options: ColumnFilterOption[]) => (
    <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
      {title}
      <DataTableColumnFilter title={title} options={options} selected={colFilters[key] ?? []} onChange={(v) => setColFilter(key, v)} />
    </div>
  );
  const sortFilterHeader = (title: string, key: string, options: ColumnFilterOption[]) =>
    function SortFilterHeader({ column }: { column: Parameters<typeof DataTableColumnHeader<Ledger, unknown>>[0]["column"] }) {
      return (
        <div className="flex items-center justify-center gap-1">
          <DataTableColumnHeader column={column} title={title} />
          <DataTableColumnFilter title={title} options={options} selected={colFilters[key] ?? []} onChange={(v) => setColFilter(key, v)} />
        </div>
      );
    };

  const columns: ColumnDef<Ledger>[] = [
    {
      id: "name",
      accessorKey: "name",
      enableHiding: false,
      header: ({ column }) => <DataTableColumnHeader column={column} title="Party Name" />,
      cell: ({ row: { original: r } }) => (
        <div>
          <div className="flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-slate-900">
            <Users className="h-3.5 w-3.5 shrink-0 text-slate-400" /> {r.name}
          </div>
          {r.mailTo && <div className="mt-0.5 pl-5 text-[10px] text-slate-400">Mail to: {r.mailTo}</div>}
        </div>
      ),
    },
    {
      id: "group",
      header: () =>
        filterHeader("Group", "group", [
          { value: "SUNDRY_DEBTOR", label: "Customer (Debtor)" },
          { value: "SUNDRY_CREDITOR", label: "Supplier (Creditor)" },
        ]),
      cell: ({ row: { original: r } }) => (
        <div className="text-center">
          <span className="whitespace-nowrap rounded bg-slate-100 px-2 py-0.5 text-[10px]">
            {r.group === "SUNDRY_DEBTOR" ? "Customer (Debtor)" : "Supplier (Creditor)"}
          </span>
        </div>
      ),
    },
    {
      id: "city",
      accessorKey: "city",
      header: sortFilterHeader("Station", "city", toOptions(facets.city)),
      cell: ({ row: { original: r } }) => <div className="text-center whitespace-nowrap text-slate-700">{r.city || dash}</div>,
    },
    {
      id: "state",
      accessorKey: "state",
      header: sortFilterHeader("State", "state", toOptions(facets.state, stateLabel)),
      cell: ({ row: { original: r } }) => <div className="text-center whitespace-nowrap text-slate-700">{r.state ? stateLabel(r.state) : dash}</div>,
    },
    {
      id: "address",
      header: () => <div className={headCls}>Address</div>,
      cell: ({ row: { original: r } }) => (
        <div className="min-w-[180px] max-w-[260px] text-slate-600">
          {(() => {
            // Address followed by the PIN, e.g. "Mdv Sq, Nagpur, 440024".
            const full = [r.address?.trim(), r.pinCode].filter(Boolean).join(", ");
            return full ? (
              <div className="line-clamp-2 whitespace-pre-line" title={full}>
                {full}
              </div>
            ) : (
              dash
            );
          })()}
        </div>
      ),
    },
    {
      id: "contactPerson",
      accessorKey: "contactPerson",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Contact Person" className="justify-center" />,
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap">
          <div className="text-slate-700">{r.contactPerson || dash}</div>
          {r.designation && <div className="text-[10px] text-slate-400">{r.designation}</div>}
        </div>
      ),
    },
    {
      id: "phones",
      header: () => <div className={headCls}>Phones</div>,
      cell: ({ row: { original: r } }) => {
        const phones = [["M", r.mobile], ["O", r.phoneOffice], ["R", r.phoneResidence], ["F", r.fax]].filter(([, v]) => v);
        return (
          <div className="whitespace-nowrap font-mono text-xs text-slate-600">
            {phones.length === 0
              ? dash
              : phones.map(([k, v]) => (
                  <div key={k}>
                    <span className="mr-1 text-[10px] text-slate-400">{k}:</span>
                    {v}
                  </div>
                ))}
          </div>
        );
      },
    },
    {
      id: "email",
      accessorKey: "email",
      header: ({ column }) => <DataTableColumnHeader column={column} title="E-Mail" className="justify-center" />,
      cell: ({ row: { original: r } }) => <div className="text-center whitespace-nowrap font-mono text-xs text-slate-700">{r.email || dash}</div>,
    },
    {
      id: "website",
      header: () => <div className={headCls}>Website</div>,
      cell: ({ row: { original: r } }) =>
        r.website ? (
          <div className="text-center whitespace-nowrap">
            <a
              href={/^https?:\/\//i.test(r.website) ? r.website : `https://${r.website}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="text-blue-600 hover:underline"
            >
              {r.website}
            </a>
          </div>
        ) : (
          <div className="text-center">{dash}</div>
        ),
    },
    {
      id: "gstin",
      header: () => <div className={headCls}>GSTIN</div>,
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap">
          <div className="font-mono text-xs text-slate-800">{r.gstin || dash}</div>
          {r.gstinDate && <div className="text-[10px] text-slate-400">Since {fmtDate(r.gstinDate)}</div>}
        </div>
      ),
    },
    {
      id: "pan",
      header: () => <div className={headCls}>PAN</div>,
      cell: ({ row: { original: r } }) => <div className="text-center whitespace-nowrap font-mono text-xs text-slate-700">{r.pan || dash}</div>,
    },
    {
      id: "ledgerType",
      header: () => filterHeader("Ledger Type", "ledgerType", toOptions(facets.ledgerType, (v) => LEDGER_TYPE_LABELS[v] || v)),
      cell: ({ row: { original: r } }) => {
        const type = FILTER_VALUE.ledgerType(r);
        return (
          <div className="text-center">
            <span
              className={`whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-medium ${
                type === "REGISTERED" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
              }`}
            >
              {LEDGER_TYPE_LABELS[type] || type}
            </span>
          </div>
        );
      },
    },
    {
      id: "gstHeading",
      header: () => filterHeader("GST Heading", "gstHeading", toOptions(facets.gstHeading, (v) => GST_HEADING_LABELS[v] || v)),
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap text-slate-600">{GST_HEADING_LABELS[FILTER_VALUE.gstHeading(r)]}</div>
      ),
    },
    {
      id: "regNo",
      header: () => filterHeader("Reg. No.", "regNo", toOptions(facets.regNo)),
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap">
          <div className="text-slate-700">{r.regNo || dash}</div>
          {r.regNoExpiry && <div className="text-[10px] text-slate-400">Exp {fmtDate(r.regNoExpiry)}</div>}
        </div>
      ),
    },
    {
      id: "balancing",
      header: () =>
        filterHeader("Balancing", "balancing", [
          { value: "BILL_BY_BILL", label: "Bill by Bill" },
          { value: "ON_ACCOUNT", label: "On Account" },
        ]),
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap text-slate-600">{r.balancingMethod === "ON_ACCOUNT" ? "On Account" : "Bill by Bill"}</div>
      ),
    },
    {
      id: "openingBalance",
      accessorKey: "openingBalance",
      header: sortFilterHeader("Opening", "opening", [
        { value: "DR", label: "Dr balance" },
        { value: "CR", label: "Cr balance" },
        { value: "NONE", label: "No opening" },
      ]),
      cell: ({ row: { original: r } }) => (
        <div className="text-right whitespace-nowrap font-mono text-xs text-slate-800">
          {r.openingBalance ? `${inr(r.openingBalance)} ${r.openingType === "CR" ? "Cr" : "Dr"}` : dash}
        </div>
      ),
    },
    {
      id: "creditLimit",
      accessorKey: "creditLimit",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Credit Limit" className="justify-center" />,
      cell: ({ row: { original: r } }) => (
        <div className="text-right whitespace-nowrap font-mono text-xs text-slate-800">
          {r.group === "SUNDRY_DEBTOR" && r.creditLimit ? inr(r.creditLimit) : dash}
        </div>
      ),
    },
    {
      id: "ledgerDate",
      accessorKey: "ledgerDate",
      header: ({ column }) => <DataTableColumnHeader column={column} title="Ledger Date" className="justify-center" />,
      cell: ({ row: { original: r } }) => (
        <div className="text-center whitespace-nowrap text-slate-600">{r.ledgerDate ? fmtDate(r.ledgerDate) : dash}</div>
      ),
    },
    {
      id: "hidden",
      header: () =>
        filterHeader("Hidden", "hidden", [
          { value: "NO", label: "No" },
          { value: "YES", label: "Yes" },
        ]),
      cell: ({ row: { original: r } }) => (
        <div className="text-center">
          {r.isHidden ? <span className="rounded bg-amber-50 px-2 py-0.5 text-[10px] text-amber-700">Yes</span> : <span className="text-slate-400">No</span>}
        </div>
      ),
    },
    {
      id: "actions",
      enableHiding: false,
      header: () => <div className={headCls}>Actions</div>,
      cell: ({ row: { original: r } }) => (
        <div className="flex items-center justify-center gap-1.5 whitespace-nowrap">
          <IconTooltip label="View Ledger">
            <Link
              href={`${statementBase}?ledgerId=${r._id}`}
              aria-label={`View ledger of ${r.name}`}
              className="inline-flex h-7 items-center justify-center rounded-md border border-slate-200 bg-white px-2 text-slate-700 transition-colors hover:bg-slate-50"
            >
              <BookOpen className="h-3.5 w-3.5" />
            </Link>
          </IconTooltip>
          <IconTooltip label="Edit Ledger">
            <Button variant="outline" size="sm" aria-label="Edit Ledger" className="h-7 px-2" onClick={() => openEdit(r)}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </IconTooltip>
          <IconTooltip label="Delete Ledger">
            <Button variant="outline" size="sm" aria-label="Delete Ledger" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}>
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </IconTooltip>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {!open ? (
        <>
          <ActiveCompanyBar companies={companies} activeCompanyId={activeCompanyId} onChange={setActiveCompanyId} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-semibold text-slate-900">8. Ledger Creation (Customers &amp; Suppliers)</h1>
              <p className="text-xs text-slate-500">Create and manage Sundry Debtors (Customers) and Sundry Creditors (Suppliers).</p>
            </div>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4 mr-1.5" /> Add Ledger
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
            searchPlaceholder="Search name, GSTIN, PAN, phone, e-mail, station..."
            ariaLabel="Party ledgers table"
            storageKey="novacrm-marg-ledgers-columns"
            allowAllRows
            toolbarActions={
              activeFilterCount > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-9 text-xs"
                  onClick={() => {
                    setColFilters({});
                    toFirstPage();
                  }}
                >
                  <FilterX className="mr-1.5 h-3.5 w-3.5" /> Clear filters ({activeFilterCount})
                </Button>
              ) : null
            }
          />
        </>
      ) : (
        <div className="mx-auto max-w-5xl space-y-5 pb-10">
          {/* Full-page Header (matching Company Profile & Sales Bill Forms) */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 px-2.5">
                <ArrowLeft className="h-4 w-4" />
              </Button>
              <div>
                <h1 className="text-xl font-semibold text-slate-900">
                  {editId ? `Edit Party Ledger${form.name ? `: ${form.name}` : ""}` : "New Party Ledger"}
                </h1>
                <p className="text-xs text-slate-500">
                  Configure customer or supplier profile, GST details, contact info, and address.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" disabled={submitting} onClick={() => submit()}>
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Ledger" : "Save Ledger"}
              </Button>
            </div>
          </div>

          {/* Full-page Form Card */}
          <form onSubmit={submit} className="rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="space-y-6 p-4 sm:p-6">
              {/* Section 1: Ledger Details */}
              <div className="space-y-3">
                <h2 className="text-xs font-semibold text-slate-900">Ledger Details</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="Ledger Name" required className="md:col-span-2">
                    <Input
                      required
                      autoFocus
                      value={form.name}
                      onChange={(e) => set("name", e.target.value.toUpperCase())}
                      placeholder="Enter customer or supplier name"
                      className="h-9 text-xs uppercase"
                    />
                  </Field>
                  <Field label="Station">
                    <Input value={form.city} onChange={(e) => set("city", e.target.value.toUpperCase())} placeholder="City / town" className="h-9 text-xs uppercase" />
                  </Field>
                  <Field label="Account Group">
                    <div
                      title="Account group is fixed once chosen"
                      className="flex h-9 w-full cursor-not-allowed items-center justify-between rounded-lg border border-input bg-slate-50 px-2.5 text-xs text-slate-700"
                    >
                      <span>{form.group === "SUNDRY_CREDITOR" ? "Sundry Creditors (Supplier)" : "Sundry Debtors (Customer)"}</span>
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </Field>
                  <Field label="Balancing Method">
                    <select value={form.balancingMethod} onChange={(e) => set("balancingMethod", e.target.value as LedgerForm["balancingMethod"])} className={selectCls}>
                      <option value="BILL_BY_BILL">Bill by Bill</option>
                      <option value="ON_ACCOUNT">On Account</option>
                    </select>
                  </Field>
                  <Field label="Opening Balance (₹)">
                    <div className="flex gap-1.5">
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="0.00"
                        value={form.openingBalance}
                        onChange={(e) => set("openingBalance", e.target.value)}
                        className="h-9 min-w-0 flex-1 text-right font-mono text-xs"
                      />
                      <div
                        aria-label="Opening balance type"
                        title={form.group === "SUNDRY_CREDITOR" ? "Suppliers open with a credit (Cr) balance" : "Customers open with a debit (Dr) balance"}
                        className="flex h-9 w-20 shrink-0 cursor-not-allowed items-center justify-between rounded-lg border border-input bg-slate-50 px-2.5 text-xs text-slate-700"
                      >
                        <span>{form.openingType === "CR" ? "Cr" : "Dr"}</span>
                        <Lock className="h-3 w-3 text-slate-400" />
                      </div>
                    </div>
                  </Field>
                  {form.group === "SUNDRY_DEBTOR" && (
                    <Field label="Credit Limit (₹)">
                      <Input
                        type="number"
                        min={0}
                        placeholder="0 = no limit"
                        value={form.creditLimit}
                        onChange={(e) => set("creditLimit", e.target.value)}
                        className="h-9 text-right font-mono text-xs"
                      />
                    </Field>
                  )}
                  <Field label="Ledger Date">
                    <Input type="date" value={form.ledgerDate} onChange={(e) => set("ledgerDate", e.target.value)} className="h-9 text-xs" />
                  </Field>
                </div>
              </div>

              {/* Section 2: Address */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">Address</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="Mail To" className="md:col-span-3">
                    <Input value={form.mailTo} onChange={(e) => set("mailTo", e.target.value.toUpperCase())} placeholder="Name to print on letters / envelopes" className="uppercase h-9 text-xs" />
                  </Field>
                  <Field label="Address" className="md:col-span-3">
                    <textarea
                      rows={3}
                      value={form.address}
                      onChange={(e) => set("address", e.target.value.toUpperCase())}
                      placeholder="Building, street, area, landmark"
                      className="uppercase w-full rounded-lg border border-input bg-white px-3 py-2 text-xs outline-none transition-colors placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                    />
                  </Field>
                  <Field label="Pin Code">
                    <Input
                      inputMode="numeric"
                      maxLength={6}
                      value={form.pinCode}
                      onChange={(e) => set("pinCode", e.target.value.replace(/\D/g, ""))}
                      placeholder="6-digit PIN"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="State">
                    <SearchableSelect
                      value={form.state}
                      onChange={onStateChange}
                      options={STATE_OPTIONS}
                      placeholder="Select state..."
                      searchPlaceholder="Type state name or code..."
                      allowClear
                      clearLabel="No state"
                    />
                  </Field>
                  <Field label="Country">
                    <div
                      title="Ledgers are created for parties in India"
                      className="flex h-9 w-full cursor-not-allowed items-center justify-between rounded-lg border border-input bg-slate-50 px-2.5 text-xs text-slate-700"
                    >
                      <span>INDIA</span>
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    </div>
                  </Field>
                </div>
              </div>

              {/* Section 3: Contact */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">Contact</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="E-Mail">
                    <Input type="email" value={form.email} onChange={(e) => set("email", e.target.value)} placeholder="name@example.com" className="h-9 text-xs" />
                  </Field>
                  <Field label="Website">
                    <Input value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="www.example.com" className="h-9 text-xs" />
                  </Field>
                  <Field label="Mobile">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={form.mobile}
                      onChange={(e) => set("mobile", digitsOnly(e.target.value))}
                      placeholder="10-digit mobile"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Contact Person">
                    <Input value={form.contactPerson} onChange={(e) => set("contactPerson", e.target.value.toUpperCase())} placeholder="Full name" className="uppercase h-9 text-xs" />
                  </Field>
                  <Field label="Designation">
                    <Input value={form.designation} onChange={(e) => set("designation", e.target.value.toUpperCase())} placeholder="e.g. Purchase Manager" className="uppercase h-9 text-xs" />
                  </Field>
                  <Field label="Phone (Office)">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={form.phoneOffice}
                      onChange={(e) => set("phoneOffice", digitsOnly(e.target.value))}
                      placeholder="Office phone with STD code"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Phone (Residence)">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={form.phoneResidence}
                      onChange={(e) => set("phoneResidence", digitsOnly(e.target.value))}
                      placeholder="Residence phone with STD code"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                  <Field label="Fax No.">
                    <Input
                      type="tel"
                      inputMode="numeric"
                      maxLength={15}
                      value={form.fax}
                      onChange={(e) => set("fax", digitsOnly(e.target.value))}
                      placeholder="Fax number"
                      className="h-9 font-mono text-xs"
                    />
                  </Field>
                </div>
              </div>

              {/* Section 4: GST & Registration */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">GST &amp; Registration</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="GST Heading">
                    <select value={form.gstHeading} onChange={(e) => set("gstHeading", e.target.value as GstHeading)} className={selectCls}>
                      {GST_HEADINGS.map((h) => (
                        <option key={h.value} value={h.value}>{h.label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field label="Ledger Type">
                    <select value={form.ledgerType} onChange={(e) => set("ledgerType", e.target.value as LedgerType)} className={selectCls}>
                      {LEDGER_TYPES.map((t) => (
                        <option key={t.value} value={t.value}>{t.label}</option>
                      ))}
                    </select>
                  </Field>
                  <div className="hidden md:block" />
                  <Field label="GSTIN" required={form.ledgerType === "REGISTERED"}>
                    <Input
                      value={form.gstin}
                      onChange={(e) => onGstinChange(e.target.value)}
                      placeholder="15-char GSTIN"
                      maxLength={15}
                      className="h-9 font-mono text-xs uppercase"
                    />
                  </Field>
                  <Field label="GSTIN Date">
                    <Input type="date" value={form.gstinDate} onChange={(e) => set("gstinDate", e.target.value)} className="h-9 text-xs" />
                  </Field>
                  <Field label="I.T. PAN No.">
                    <Input
                      value={form.pan}
                      onChange={(e) => set("pan", e.target.value.toUpperCase())}
                      placeholder="10-char PAN"
                      maxLength={10}
                      className="h-9 font-mono text-xs uppercase"
                    />
                  </Field>
                  <Field label="Reg. No.">
                    <Input value={form.regNo} onChange={(e) => set("regNo", e.target.value.toUpperCase())} placeholder="Registration number" className="uppercase h-9 text-xs" />
                  </Field>
                  <Field label="Reg. No. Expiry">
                    <Input type="date" value={form.regNoExpiry} onChange={(e) => set("regNoExpiry", e.target.value)} className="h-9 text-xs" />
                  </Field>
                </div>
                <p className="text-[11px] text-slate-500">
                  Entering a valid GSTIN fills the state and PAN. GST Heading is set from the party&apos;s state compared with{" "}
                  {companyState ? `the company's state (${companyState})` : "the company's state"}.
                </p>
              </div>

              {/* Section 5: Other Settings */}
              <div className="space-y-3 border-t border-slate-200 pt-5">
                <h2 className="text-xs font-semibold text-slate-900">Other Settings</h2>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <Field label="Hide">
                    <select value={form.isHidden ? "YES" : "NO"} onChange={(e) => set("isHidden", e.target.value === "YES")} className={selectCls}>
                      <option value="NO">No</option>
                      <option value="YES">Yes</option>
                    </select>
                  </Field>
                </div>
              </div>
            </div>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs">
                <Save className="mr-1.5 h-3.5 w-3.5" />
                {submitting ? "Saving..." : editId ? "Update Ledger" : "Save Ledger"}
              </Button>
            </div>
          </form>

          <div className="text-xs text-slate-400">
            <button type="button" onClick={() => setOpen(false)} className="hover:text-slate-600 hover:underline">
              ← Back to Party Ledgers
            </button>
          </div>
        </div>
      )}
      <Dialog open={groupPickerOpen} onOpenChange={setGroupPickerOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Select Account Group</DialogTitle>
            <DialogDescription className="text-xs">Which group does this ledger belong to?</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                group: "SUNDRY_DEBTOR" as Group,
                title: "Sundry Debtors",
                subtitle: "Customer",
                hint: "Parties you sell to. They owe you money.",
                Icon: ArrowDownLeft,
                tone: "text-emerald-600 bg-emerald-50",
              },
              {
                group: "SUNDRY_CREDITOR" as Group,
                title: "Sundry Creditors",
                subtitle: "Supplier",
                hint: "Parties you buy from. You owe them money.",
                Icon: ArrowUpRight,
                tone: "text-amber-600 bg-amber-50",
              },
            ].map(({ group, title, subtitle, hint, Icon, tone }, i) => (
              <button
                key={group}
                type="button"
                autoFocus={i === 0}
                onClick={() => startCreate(group)}
                className="flex flex-col items-start gap-2 rounded-lg border border-slate-200 p-4 text-left transition-colors hover:border-slate-400 hover:bg-slate-50 focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <span className={`inline-flex h-8 w-8 items-center justify-center rounded-md ${tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-slate-900">{title}</span>
                  <span className="block text-[11px] font-medium text-slate-500">{subtitle}</span>
                </span>
                <span className="text-[11px] text-slate-500">{hint}</span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
