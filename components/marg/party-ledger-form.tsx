"use client";

import React, { useState } from "react";
import { ArrowLeft, Lock, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GSTIN_REGEX, INDIAN_STATES } from "@/lib/company/profile";
import { SearchableSelect, type SearchableOption } from "@/components/company/searchable-select";

export type PartyLedgerGroup = "SUNDRY_DEBTOR" | "SUNDRY_CREDITOR";
type GstHeading = "LOCAL" | "CENTRAL" | "EXPORT" | "EXEMPT";
type LedgerType = "REGISTERED" | "UNREGISTERED" | "COMPOSITION" | "CONSUMER" | "SEZ" | "OVERSEAS";

export type CreatedPartyLedger = {
  _id: string;
  name: string;
  group: PartyLedgerGroup;
  gstin?: string;
  city?: string;
  state?: string;
  mobile?: string;
};

const today = () => new Date().toISOString().slice(0, 10);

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

const STATE_OPTIONS: SearchableOption[] = INDIAN_STATES.map((st) => ({
  value: st.name,
  label: `${st.code}-${st.name.toUpperCase()}`,
}));

const digitsOnly = (v: string) => v.replace(/\D/g, "");
const stateByCode = (code: string) => INDIAN_STATES.find((s) => s.code === code)?.name || "";
const sameState = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

const selectCls =
  "h-9 w-full rounded-lg border border-input bg-white px-2.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function Field({
  label,
  required,
  className,
  children,
}: {
  label: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      <Label className="mb-1.5 block text-xs">
        {label} {required && <span className="text-red-500">*</span>}
      </Label>
      {children}
    </div>
  );
}

interface PartyLedgerFormProps {
  companyId: string;
  companyState?: string;
  group: PartyLedgerGroup;
  initialName?: string;
  backLabel?: string;
  onCancel: () => void;
  onCreated: (ledger: CreatedPartyLedger) => void;
}

export function PartyLedgerForm({
  companyId,
  companyState,
  group,
  initialName = "",
  backLabel = "Back",
  onCancel,
  onCreated,
}: PartyLedgerFormProps) {
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    name: initialName.toUpperCase(),
    city: "",
    group,
    balancingMethod: "BILL_BY_BILL" as "BILL_BY_BILL" | "ON_ACCOUNT",
    openingBalance: "",
    openingType: (group === "SUNDRY_CREDITOR" ? "CR" : "DR") as "DR" | "CR",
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
  });

  type FormState = typeof form;
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const headingFor = (state: string): GstHeading => (!state || sameState(state, companyState) ? "LOCAL" : "CENTRAL");

  const onStateChange = (state: string) => setForm((f) => ({ ...f, state, gstHeading: headingFor(state) }));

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

  const submit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!companyId) return toast.error("Please select or create a Company first");
    if (!form.name.trim()) return toast.error("Ledger name is required");
    if (form.gstin && !GSTIN_REGEX.test(form.gstin)) return toast.error("Enter a valid 15-character GSTIN");
    if (form.mobile && form.mobile.length !== 10) return toast.error("Mobile number must be 10 digits");
    if (form.ledgerType === "REGISTERED" && !form.gstin) return toast.error("GSTIN is required for a registered ledger");

    setSubmitting(true);
    try {
      const payload = {
        ...form,
        companyId,
        creditLimit: Number(form.creditLimit || 0),
        openingBalance: Number(form.openingBalance || 0),
      };
      const res = await fetch("/api/v1/marg/ledgers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.data) {
        return toast.error(json.error || "Failed to save ledger");
      }
      toast.success("Party ledger created");
      onCreated(json.data);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} className="h-8 px-2.5">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">New Party Ledger</h1>
            <p className="text-xs text-slate-500">
              Configure customer or supplier profile, GST details, contact info, and address.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" size="sm" disabled={submitting} onClick={() => submit()}>
            <Save className="mr-1.5 h-3.5 w-3.5" />
            {submitting ? "Saving..." : "Save Ledger"}
          </Button>
        </div>
      </div>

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
                <Input
                  value={form.city}
                  onChange={(e) => set("city", e.target.value.toUpperCase())}
                  placeholder="City / town"
                  className="h-9 text-xs uppercase"
                />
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
                <select
                  value={form.balancingMethod}
                  onChange={(e) => set("balancingMethod", e.target.value as FormState["balancingMethod"])}
                  className={selectCls}
                >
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
                <Input
                  value={form.mailTo}
                  onChange={(e) => set("mailTo", e.target.value.toUpperCase())}
                  placeholder="Name to print on letters / envelopes"
                  className="h-9 text-xs uppercase"
                />
              </Field>
              <Field label="Address" className="md:col-span-3">
                <textarea
                  rows={3}
                  value={form.address}
                  onChange={(e) => set("address", e.target.value.toUpperCase())}
                  placeholder="Building, street, area, landmark"
                  className="w-full rounded-lg border border-input bg-white px-3 py-2 text-xs uppercase outline-none transition-colors placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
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
                <Input
                  value={form.contactPerson}
                  onChange={(e) => set("contactPerson", e.target.value.toUpperCase())}
                  placeholder="Full name"
                  className="h-9 text-xs uppercase"
                />
              </Field>
              <Field label="Designation">
                <Input
                  value={form.designation}
                  onChange={(e) => set("designation", e.target.value.toUpperCase())}
                  placeholder="e.g. Purchase Manager"
                  className="h-9 text-xs uppercase"
                />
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
                    <option key={h.value} value={h.value}>
                      {h.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Ledger Type">
                <select value={form.ledgerType} onChange={(e) => set("ledgerType", e.target.value as LedgerType)} className={selectCls}>
                  {LEDGER_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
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
                <Input
                  value={form.regNo}
                  onChange={(e) => set("regNo", e.target.value.toUpperCase())}
                  placeholder="Registration number"
                  className="h-9 text-xs uppercase"
                />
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

        <div className="flex flex-wrap items-center justify-end gap-2 rounded-b-xl border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" size="sm" onClick={onCancel} className="h-8 text-xs">
            Cancel
          </Button>
          <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs">
            <Save className="mr-1.5 h-3.5 w-3.5" />
            {submitting ? "Saving..." : "Save Ledger"}
          </Button>
        </div>
      </form>

      <div className="text-xs text-slate-400">
        <button type="button" onClick={onCancel} className="hover:text-slate-600 hover:underline">
          ← {backLabel}
        </button>
      </div>
    </div>
  );
}
