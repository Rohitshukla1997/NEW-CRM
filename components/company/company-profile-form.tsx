"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Landmark,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Star,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SearchableSelect } from "@/components/company/searchable-select";
import { setStoredMargCompanyId, useActiveMargCompany } from "@/components/marg/active-company-bar";
import {
  BANK_ACCOUNT_TYPES,
  BANK_ACCOUNT_TYPE_LABELS,
  COUNTRIES,
  CURRENCIES,
  GST_RATES,
  GST_REGISTRATION_CATEGORIES,
  INDIAN_STATES,
  getCurrentFinancialYear,
  isGstCategoryRequiringGstin,
  isValidEmail,
  isValidGstinOrUin,
  isValidIfsc,
  isValidPan,
  isValidPhone,
  isValidWebsite,
  maskAccountNumber,
  suggestAbbreviation,
  type BankAccountTypeValue,
  type GstCategoryValue,
} from "@/lib/company/profile";

const TABS = [
  { id: "general", label: "General Information", icon: Building2 },
  { id: "tax", label: "Tax & Registration", icon: FileText },
  { id: "contact", label: "Contact Information", icon: MapPin },
  { id: "banks", label: "Bank Accounts", icon: Landmark },
] as const;

type TabId = (typeof TABS)[number]["id"];

type ParentCandidate = {
  _id: string;
  name: string;
  abbreviation?: string;
  companyCode?: string;
  parentCompanyId?: string | null;
};

type BankAccountRow = {
  _id: string;
  accountHolderName: string;
  bankName: string;
  accountNumberLast4: string;
  accountNumberMasked: string;
  ifscCode: string;
  branchName: string;
  accountType: BankAccountTypeValue;
  isDefault: boolean;
  isActive: boolean;
  /** Present only for unsaved staged accounts during company creation */
  _pendingAccountNumber?: string;
  _pendingConfirmAccountNumber?: string;
};

type CompanyFormState = {
  name: string;
  abbreviation: string;
  companyCode: string;
  parentCompanyId: string;
  country: string;
  defaultCurrency: string;
  companyLogo: string;
  description: string;
  gstCategory: GstCategoryValue;
  gstin: string;
  pan: string;
  defaultGstRate: number;
  dateOfEstablishment: string;
  dateOfIncorporation: string;
  registrationDetails: string;
  financialYear: string;
  phone: string;
  email: string;
  fax: string;
  website: string;
  structuredAddress: {
    line1: string;
    line2: string;
    city: string;
    district: string;
    state: string;
    stateCode: string;
    postalCode: string;
    country: string;
  };
};

type BankFormState = {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifscCode: string;
  branchName: string;
  accountType: BankAccountTypeValue;
  isDefault: boolean;
};

const EMPTY_FORM: CompanyFormState = {
  name: "",
  abbreviation: "",
  companyCode: "",
  parentCompanyId: "",
  country: "India",
  defaultCurrency: "INR",
  companyLogo: "",
  description: "",
  gstCategory: "UNREGISTERED",
  gstin: "",
  pan: "",
  defaultGstRate: 18,
  dateOfEstablishment: "",
  dateOfIncorporation: "",
  registrationDetails: "",
  financialYear: getCurrentFinancialYear(),
  phone: "",
  email: "",
  fax: "",
  website: "",
  structuredAddress: {
    line1: "",
    line2: "",
    city: "",
    district: "",
    state: "",
    stateCode: "",
    postalCode: "",
    country: "India",
  },
};

const EMPTY_BANK_FORM: BankFormState = {
  accountHolderName: "",
  bankName: "",
  accountNumber: "",
  confirmAccountNumber: "",
  ifscCode: "",
  branchName: "",
  accountType: "CURRENT",
  isDefault: false,
};

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p className="mt-1 flex items-center gap-1 text-[11px] text-red-600">
      <AlertCircle className="h-3 w-3 shrink-0" />
      <span>{message}</span>
    </p>
  );
}

function getTabForField(field: string): TabId {
  if (
    ["name", "abbreviation", "companyCode", "parentCompanyId", "country", "defaultCurrency", "companyLogo", "description"].includes(
      field
    )
  ) {
    return "general";
  }
  if (
    ["gstCategory", "gstin", "pan", "defaultGstRate", "dateOfEstablishment", "dateOfIncorporation", "registrationDetails"].includes(
      field
    )
  ) {
    return "tax";
  }
  if (field.startsWith("structuredAddress") || ["phone", "email", "fax", "website"].includes(field)) {
    return "contact";
  }
  return "general";
}

function getDescendantIds(all: ParentCandidate[], rootId: string): Set<string> {
  const blocked = new Set<string>([rootId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of all) {
      if (c.parentCompanyId && blocked.has(String(c.parentCompanyId)) && !blocked.has(c._id)) {
        blocked.add(c._id);
        changed = true;
      }
    }
  }
  return blocked;
}

export function CompanyProfileForm({
  mode,
  companyId,
}: {
  mode: "create" | "edit";
  companyId?: string;
}) {
  const router = useRouter();
  const { reloadCompanies } = useActiveMargCompany();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [activeTab, setActiveTab] = useState<TabId>("general");

  useEffect(() => {
    const tabParam = new URLSearchParams(window.location.search).get("tab");
    if (tabParam && TABS.some((t) => t.id === tabParam)) {
      setActiveTab(tabParam as TabId);
    }
  }, []);
  const [form, setForm] = useState<CompanyFormState>(EMPTY_FORM);
  const [initialSnapshot, setInitialSnapshot] = useState<string>(JSON.stringify(EMPTY_FORM));
  const [abbreviationTouched, setAbbreviationTouched] = useState(mode === "edit");
  const [allCompanies, setAllCompanies] = useState<ParentCandidate[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccountRow[]>([]);
  const [loading, setLoading] = useState(mode === "edit");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [confirmCancelOpen, setConfirmCancelOpen] = useState(false);

  // Bank account modal state
  const [bankDialogOpen, setBankDialogOpen] = useState(false);
  const [editingBankId, setEditingBankId] = useState<string | null>(null);
  const [bankForm, setBankForm] = useState<BankFormState>(EMPTY_BANK_FORM);
  const [bankErrors, setBankErrors] = useState<Record<string, string>>({});
  const [bankSaving, setBankSaving] = useState(false);
  const [deleteBankTarget, setDeleteBankTarget] = useState<BankAccountRow | null>(null);
  const [bankDeleting, setBankDeleting] = useState(false);
  const [revealedAccounts, setRevealedAccounts] = useState<Record<string, string>>({});
  const [revealingAccountId, setRevealingAccountId] = useState<string | null>(null);

  const isDirty = useMemo(
    () => JSON.stringify(form) !== initialSnapshot || (mode === "create" && bankAccounts.length > 0),
    [form, initialSnapshot, mode, bankAccounts.length]
  );

  // Browser navigation guard for unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!isDirty || saving) return;
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [isDirty, saving]);

  const loadCompanies = useCallback(async () => {
    const res = await fetch("/api/v1/marg/companies");
    if (!res.ok) return;
    const json = await res.json();
    setAllCompanies(json.data || []);
  }, []);

  const loadCompanyDetail = useCallback(async () => {
    if (mode !== "edit" || !companyId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/marg/companies/${companyId}`);
      if (!res.ok) {
        toast.error("Failed to load company details");
        router.push("/dashboard/deals/company");
        return;
      }
      const json = await res.json();
      const c = json.data;
      const addr = c.structuredAddress || {};
      const loadedAbbr = c.abbreviation || "";
      const suggestedAbbr = !loadedAbbr && c.name ? suggestAbbreviation(c.name) : loadedAbbr;
      const nextForm: CompanyFormState = {
        name: c.name || "",
        abbreviation: suggestedAbbr,
        companyCode: c.companyCode || "",
        parentCompanyId: c.parentCompanyId ? String(c.parentCompanyId) : "",
        country: c.country || addr.country || "India",
        defaultCurrency: c.defaultCurrency || c.currency || "INR",
        companyLogo: c.companyLogo || "",
        description: c.description || "",
        gstCategory: c.gstCategory || (c.gstin ? "REGISTERED_REGULAR" : "UNREGISTERED"),
        gstin: c.gstin || "",
        pan: c.pan || "",
        defaultGstRate: c.defaultGstRate ?? 18,
        dateOfEstablishment: c.dateOfEstablishment ? new Date(c.dateOfEstablishment).toISOString().slice(0, 10) : "",
        dateOfIncorporation: c.dateOfIncorporation ? new Date(c.dateOfIncorporation).toISOString().slice(0, 10) : "",
        registrationDetails: c.registrationDetails || "",
        financialYear: c.financialYear || getCurrentFinancialYear(),
        phone: c.phone || "",
        email: c.email || "",
        fax: c.fax || "",
        website: c.website || "",
        structuredAddress: {
          line1: addr.line1 || "",
          line2: addr.line2 || "",
          city: addr.city || "",
          district: addr.district || "",
          state: addr.state || c.state || "",
          stateCode: addr.stateCode || "",
          postalCode: addr.postalCode || "",
          country: addr.country || c.country || "India",
        },
      };
      setForm(nextForm);
      setAbbreviationTouched(Boolean(loadedAbbr));
      setInitialSnapshot(JSON.stringify(nextForm));
      setBankAccounts(json.bankAccounts || []);
    } finally {
      setLoading(false);
    }
  }, [mode, companyId, router]);

  useEffect(() => {
    loadCompanies();
    loadCompanyDetail();
  }, [loadCompanies, loadCompanyDetail]);

  const countryOptions = useMemo(() => COUNTRIES.map((c) => ({ value: c, label: c })), []);
  const currencyOptions = useMemo(
    () =>
      CURRENCIES.map((c) => ({
        value: c.code,
        label: c.code,
        sublabel: `${c.name} (${c.symbol})`,
      })),
    []
  );
  const stateOptions = useMemo(
    () =>
      INDIAN_STATES.map((s) => ({
        value: s.name,
        label: s.name,
        sublabel: `Code ${s.code}`,
      })),
    []
  );

  const parentOptions = useMemo(() => {
    const blocked = mode === "edit" && companyId ? getDescendantIds(allCompanies, companyId) : new Set<string>();
    return allCompanies
      .filter((c) => !blocked.has(c._id))
      .map((c) => ({
        value: c._id,
        label: c.name,
        sublabel: c.abbreviation || c.companyCode || "",
      }));
  }, [allCompanies, mode, companyId]);

  const tabErrorCounts = useMemo(() => {
    const counts: Record<TabId, number> = { general: 0, tax: 0, contact: 0, banks: 0 };
    for (const key of Object.keys(errors)) {
      if (!errors[key]) continue;
      counts[getTabForField(key)] += 1;
    }
    return counts;
  }, [errors]);

  const setField = <K extends keyof CompanyFormState>(key: K, value: CompanyFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key as string]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key as string];
        return next;
      });
    }
  };

  const setAddressField = <K extends keyof CompanyFormState["structuredAddress"]>(
    key: K,
    value: CompanyFormState["structuredAddress"][K]
  ) => {
    setForm((prev) => ({
      ...prev,
      structuredAddress: { ...prev.structuredAddress, [key]: value },
    }));
  };

  const handleNameChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      name: value,
      abbreviation: !abbreviationTouched ? suggestAbbreviation(value) : prev.abbreviation,
    }));
    if (errors.name) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.name;
        return next;
      });
    }
  };

  const handleRegenerateAbbreviation = () => {
    const next = suggestAbbreviation(form.name);
    setAbbreviationTouched(false);
    setField("abbreviation", next);
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
    if (!allowed.includes(file.type)) {
      toast.error("Please upload a PNG, JPEG, WEBP, or SVG image.");
      return;
    }
    if (file.size > 1.5 * 1024 * 1024) {
      toast.error("Logo image must be smaller than 1.5 MB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setField("companyLogo", reader.result);
      }
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const validateAll = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!form.name.trim()) next.name = "Company name is required";
    const abbr = form.abbreviation.trim().toUpperCase();
    if (!abbr) {
      next.abbreviation = "Company abbreviation is required";
    } else if (!/^[A-Z0-9_-]{1,20}$/.test(abbr)) {
      next.abbreviation = "Use 1–20 letters, numbers, hyphens, or underscores";
    }
    if (form.gstin.trim() && !isValidGstinOrUin(form.gstin)) {
      next.gstin = "Enter a valid 15-character GSTIN / UIN";
    }
    if (isGstCategoryRequiringGstin(form.gstCategory) && !form.gstin.trim()) {
      const catLabel = GST_REGISTRATION_CATEGORIES.find((c) => c.value === form.gstCategory)?.label || form.gstCategory;
      next.gstin = `GSTIN / UIN is required for ${catLabel}`;
    }
    if (form.pan.trim() && !isValidPan(form.pan)) {
      next.pan = "Enter a valid 10-character PAN (e.g., ABCDE1234F)";
    }
    if (form.phone.trim() && !isValidPhone(form.phone)) {
      next.phone = "Enter a valid phone number";
    }
    if (form.email.trim() && !isValidEmail(form.email)) {
      next.email = "Enter a valid email address";
    }
    if (form.website.trim() && !isValidWebsite(form.website)) {
      next.website = "Enter a valid website URL (e.g., https://example.com)";
    }
    return next;
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      const firstField = Object.keys(validationErrors)[0];
      setActiveTab(getTabForField(firstField));
      toast.error("Please fix the highlighted validation errors before saving.");
      return;
    }

    setSaving(true);
    setErrors({});
    try {
      const payload = {
        ...form,
        abbreviation: form.abbreviation.trim().toUpperCase(),
        gstin: form.gstin.trim().toUpperCase(),
        pan: form.pan.trim().toUpperCase(),
        parentCompanyId: form.parentCompanyId || null,
        state: form.structuredAddress.state || "",
        currency: form.defaultCurrency,
        ...(mode === "edit" ? { id: companyId } : {}),
        ...(mode === "create"
          ? {
              bankAccounts: bankAccounts.map((acc) => ({
                accountHolderName: acc.accountHolderName,
                bankName: acc.bankName,
                accountNumber: acc._pendingAccountNumber || "",
                confirmAccountNumber: acc._pendingConfirmAccountNumber || "",
                ifscCode: acc.ifscCode,
                branchName: acc.branchName,
                accountType: acc.accountType,
                isDefault: acc.isDefault,
              })),
            }
          : {}),
      };

      const res = await fetch("/api/v1/marg/companies", {
        method: mode === "edit" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.fieldErrors) {
          setErrors(json.fieldErrors);
          const firstField = Object.keys(json.fieldErrors)[0];
          if (firstField) setActiveTab(getTabForField(firstField));
        }
        toast.error(json.error || "Failed to save company");
        return;
      }

      if (mode === "create" && json.data?._id) {
        setStoredMargCompanyId(json.data._id);
      }
      setInitialSnapshot(JSON.stringify(form));
      await reloadCompanies(true);
      toast.success(mode === "edit" ? "Company updated successfully" : "Company created successfully");
      router.push(mode === "edit" && companyId ? `/company-workspace/${companyId}` : "/dashboard/deals/company");
    } catch {
      toast.error("Network error while saving company");
    } finally {
      setSaving(false);
    }
  };

  const handleCancelClick = () => {
    if (isDirty) {
      setConfirmCancelOpen(true);
    } else {
      router.push("/dashboard/deals/company");
    }
  };

  const currentTabIndex = TABS.findIndex((t) => t.id === activeTab);
  const goPrev = () => {
    if (currentTabIndex > 0) setActiveTab(TABS[currentTabIndex - 1].id);
  };
  const goNext = () => {
    if (currentTabIndex < TABS.length - 1) setActiveTab(TABS[currentTabIndex + 1].id);
  };

  // Bank Account CRUD
  const openAddBank = () => {
    setEditingBankId(null);
    setBankForm({ ...EMPTY_BANK_FORM, isDefault: bankAccounts.length === 0 });
    setBankErrors({});
    setBankDialogOpen(true);
  };

  const openEditBank = (acc: BankAccountRow) => {
    setEditingBankId(acc._id);
    setBankForm({
      accountHolderName: acc.accountHolderName,
      bankName: acc.bankName,
      accountNumber: acc._pendingAccountNumber || "",
      confirmAccountNumber: acc._pendingConfirmAccountNumber || "",
      ifscCode: acc.ifscCode,
      branchName: acc.branchName || "",
      accountType: acc.accountType,
      isDefault: acc.isDefault,
    });
    setBankErrors({});
    setBankDialogOpen(true);
  };

  const validateBankForm = (isEditingExisting: boolean): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!bankForm.accountHolderName.trim()) next.accountHolderName = "Account holder name is required";
    if (!bankForm.bankName.trim()) next.bankName = "Bank name is required";
    const acct = bankForm.accountNumber.trim();
    const confirm = bankForm.confirmAccountNumber.trim();
    if (!isEditingExisting || acct || confirm) {
      if (!/^[0-9]{6,22}$/.test(acct)) {
        next.accountNumber = "Account number must be 6 to 22 digits";
      }
      if (acct !== confirm) {
        next.confirmAccountNumber = "Account numbers do not match";
      }
    }
    if (!isValidIfsc(bankForm.ifscCode)) {
      next.ifscCode = "Enter a valid 11-character IFSC code (e.g., HDFC0001234)";
    }
    return next;
  };

  const saveBankAccount = async () => {
    const isEditingPersisted = mode === "edit" && Boolean(editingBankId);
    const vErrors = validateBankForm(isEditingPersisted);
    if (Object.keys(vErrors).length > 0) {
      setBankErrors(vErrors);
      return;
    }

    if (mode === "create") {
      const last4 = bankForm.accountNumber.trim().slice(-4);
      setBankAccounts((prev) => {
        const makeDefault = prev.length === 0 ? true : bankForm.isDefault;
        const base = makeDefault ? prev.map((a) => ({ ...a, isDefault: false })) : [...prev];
        if (editingBankId) {
          return base.map((a) =>
            a._id === editingBankId
              ? {
                  ...a,
                  accountHolderName: bankForm.accountHolderName.trim(),
                  bankName: bankForm.bankName.trim(),
                  accountNumberLast4: last4,
                  accountNumberMasked: maskAccountNumber(last4),
                  ifscCode: bankForm.ifscCode.trim().toUpperCase(),
                  branchName: bankForm.branchName.trim(),
                  accountType: bankForm.accountType,
                  isDefault: makeDefault || a.isDefault,
                  _pendingAccountNumber: bankForm.accountNumber.trim(),
                  _pendingConfirmAccountNumber: bankForm.confirmAccountNumber.trim(),
                }
              : a
          );
        }
        return [
          ...base,
          {
            _id: `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            accountHolderName: bankForm.accountHolderName.trim(),
            bankName: bankForm.bankName.trim(),
            accountNumberLast4: last4,
            accountNumberMasked: maskAccountNumber(last4),
            ifscCode: bankForm.ifscCode.trim().toUpperCase(),
            branchName: bankForm.branchName.trim(),
            accountType: bankForm.accountType,
            isDefault: makeDefault,
            isActive: true,
            _pendingAccountNumber: bankForm.accountNumber.trim(),
            _pendingConfirmAccountNumber: bankForm.confirmAccountNumber.trim(),
          },
        ];
      });
      setBankDialogOpen(false);
      toast.success(editingBankId ? "Bank account updated" : "Bank account added (will save with company)");
      return;
    }

    if (!companyId) return;
    setBankSaving(true);
    try {
      const res = await fetch(`/api/v1/marg/companies/${companyId}/bank-accounts`, {
        method: editingBankId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingBankId ? { accountId: editingBankId } : {}),
          accountHolderName: bankForm.accountHolderName.trim(),
          bankName: bankForm.bankName.trim(),
          ...(bankForm.accountNumber.trim()
            ? {
                accountNumber: bankForm.accountNumber.trim(),
                confirmAccountNumber: bankForm.confirmAccountNumber.trim(),
              }
            : {}),
          ifscCode: bankForm.ifscCode.trim().toUpperCase(),
          branchName: bankForm.branchName.trim(),
          accountType: bankForm.accountType,
          isDefault: bankForm.isDefault,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json.fieldErrors) setBankErrors(json.fieldErrors);
        toast.error(json.error || "Failed to save bank account");
        return;
      }
      const listRes = await fetch(`/api/v1/marg/companies/${companyId}/bank-accounts`);
      if (listRes.ok) {
        const listJson = await listRes.json();
        setBankAccounts(listJson.data || []);
      }
      if (editingBankId) {
        setRevealedAccounts((prev) => {
          if (!prev[editingBankId]) return prev;
          const next = { ...prev };
          delete next[editingBankId];
          return next;
        });
      }
      setBankDialogOpen(false);
      toast.success(editingBankId ? "Bank account updated" : "Bank account added");
    } finally {
      setBankSaving(false);
    }
  };

  const toggleRevealAccount = async (acc: BankAccountRow) => {
    if (revealedAccounts[acc._id]) {
      setRevealedAccounts((prev) => {
        const next = { ...prev };
        delete next[acc._id];
        return next;
      });
      return;
    }

    if (mode === "create" || acc._pendingAccountNumber) {
      if (acc._pendingAccountNumber) {
        setRevealedAccounts((prev) => ({ ...prev, [acc._id]: acc._pendingAccountNumber! }));
      }
      return;
    }

    if (!companyId) return;
    setRevealingAccountId(acc._id);
    try {
      const res = await fetch(`/api/v1/marg/companies/${companyId}/bank-accounts/${acc._id}/reveal`);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.accountNumber) {
        toast.error(json.error || "Failed to reveal account number");
        return;
      }
      setRevealedAccounts((prev) => ({ ...prev, [acc._id]: json.accountNumber }));
    } catch {
      toast.error("Failed to reveal account number");
    } finally {
      setRevealingAccountId(null);
    }
  };

  const setDefaultBank = async (acc: BankAccountRow) => {
    if (acc.isDefault) return;
    if (mode === "create") {
      setBankAccounts((prev) => prev.map((a) => ({ ...a, isDefault: a._id === acc._id })));
      toast.success("Default bank account updated");
      return;
    }
    if (!companyId) return;
    const res = await fetch(`/api/v1/marg/companies/${companyId}/bank-accounts`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accountId: acc._id, isDefault: true }),
    });
    if (!res.ok) {
      toast.error("Failed to update default bank account");
      return;
    }
    setBankAccounts((prev) => prev.map((a) => ({ ...a, isDefault: a._id === acc._id })));
    toast.success("Default bank account updated");
  };

  const confirmDeleteBank = async () => {
    if (!deleteBankTarget) return;
    if (mode === "create") {
      setBankAccounts((prev) => {
        const remaining = prev.filter((a) => a._id !== deleteBankTarget._id);
        if (deleteBankTarget.isDefault && remaining.length > 0) {
          remaining[0] = { ...remaining[0], isDefault: true };
        }
        return remaining;
      });
      setDeleteBankTarget(null);
      toast.success("Bank account removed");
      return;
    }
    if (!companyId) return;
    setBankDeleting(true);
    try {
      const res = await fetch(
        `/api/v1/marg/companies/${companyId}/bank-accounts?accountId=${deleteBankTarget._id}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        toast.error("Failed to remove bank account");
        return;
      }
      const listRes = await fetch(`/api/v1/marg/companies/${companyId}/bank-accounts`);
      if (listRes.ok) {
        const listJson = await listRes.json();
        setBankAccounts(listJson.data || []);
      }
      setDeleteBankTarget(null);
      toast.success("Bank account removed");
    } finally {
      setBankDeleting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-xs text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading company profile...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 pb-10">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={handleCancelClick} className="h-8 px-2.5">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-xl font-semibold text-slate-900">
              {mode === "edit" ? `Edit Company${form.name ? `: ${form.name}` : ""}` : "New Company"}
            </h1>
            <p className="text-xs text-slate-500">
              Configure general profile, tax &amp; registration, contact details, and bank accounts.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {isDirty && (
            <Badge variant="outline" className="border-amber-300 bg-amber-50 text-[11px] text-amber-700">
              Unsaved changes
            </Badge>
          )}
          <Button type="button" variant="outline" size="sm" onClick={handleCancelClick}>
            Cancel
          </Button>
          <Button type="button" size="sm" onClick={() => handleSubmit()} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Save className="mr-1.5 h-3.5 w-3.5" />}
            {mode === "edit" ? "Update Company" : "Save Company"}
          </Button>
        </div>
      </div>

      {/* Tabbed Form Card */}
      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white shadow-xs">
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as TabId)} className="gap-0">
          <div className="border-b border-slate-200 px-4 pt-3 sm:px-6">
            <TabsList
              variant="line"
              className="h-auto w-full justify-start gap-1 overflow-x-auto pb-0 sm:gap-4"
            >
              {TABS.map((tab) => {
                const Icon = tab.icon;
                const errCount = tabErrorCounts[tab.id];
                return (
                  <TabsTrigger
                    key={tab.id}
                    value={tab.id}
                    className="flex-none gap-1.5 rounded-none px-2.5 pb-3 pt-1 text-xs font-medium text-slate-500 data-active:text-slate-900"
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{tab.label}</span>
                    {tab.id === "banks" && bankAccounts.length > 0 && (
                      <span className="ml-0.5 rounded-full bg-slate-100 px-1.5 py-0 text-[10px] font-medium text-slate-600">
                        {bankAccounts.length}
                      </span>
                    )}
                    {errCount > 0 && (
                      <span className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
                        {errCount}
                      </span>
                    )}
                  </TabsTrigger>
                );
              })}
            </TabsList>
          </div>

          <div className="p-4 sm:p-6">
            {/* TAB 1: General Information */}
            <TabsContent value="general" className="space-y-5">
              <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {form.companyLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={form.companyLogo} alt="Company logo preview" className="h-full w-full object-contain p-1" />
                  ) : (
                    <Building2 className="h-8 w-8 text-slate-300" />
                  )}
                </div>
                <div className="flex-1 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">Company Logo</div>
                  <p className="text-[11px] text-slate-500">
                    PNG, JPEG, WEBP, or SVG up to 1.5 MB. Shown on company profile and headers.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={handleLogoUpload}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="mr-1.5 h-3.5 w-3.5" />
                      {form.companyLogo ? "Replace Logo" : "Upload Logo"}
                    </Button>
                    {form.companyLogo && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs text-red-600 hover:text-red-700"
                        onClick={() => setField("companyLogo", "")}
                      >
                        <X className="mr-1 h-3.5 w-3.5" />
                        Remove
                      </Button>
                    )}
                  </div>
                  <FieldError message={errors.companyLogo} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label className="mb-1.5 block text-xs">
                    Company Name <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    value={form.name}
                    onChange={(e) => handleNameChange(e.target.value)}
                    placeholder="e.g., NovaTech Solutions Pvt. Ltd."
                    className={`h-9 text-xs ${errors.name ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.name} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">
                    Company Abbreviation <span className="text-red-500">*</span>
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      value={form.abbreviation}
                      onChange={(e) => {
                        setAbbreviationTouched(true);
                        setField("abbreviation", e.target.value.toUpperCase());
                      }}
                      placeholder="e.g., NTSPL"
                      maxLength={20}
                      className={`h-9 font-mono text-xs uppercase ${errors.abbreviation ? "border-red-500" : ""}`}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      title="Auto-generate abbreviation from Company Name"
                      onClick={handleRegenerateAbbreviation}
                      disabled={!form.name.trim()}
                      className="h-9 shrink-0 px-2.5"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">
                    Auto-generated from company name. Edit freely or click refresh to regenerate.
                  </p>
                  <FieldError message={errors.abbreviation} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Parent Company</Label>
                  <SearchableSelect
                    value={form.parentCompanyId}
                    onChange={(v) => setField("parentCompanyId", v)}
                    options={parentOptions}
                    placeholder="Select parent company (optional)"
                    searchPlaceholder="Search companies..."
                    allowClear
                    clearLabel="No parent company"
                    invalid={Boolean(errors.parentCompanyId)}
                  />
                  <FieldError message={errors.parentCompanyId} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Company Code</Label>
                  <Input
                    value={form.companyCode}
                    onChange={(e) => setField("companyCode", e.target.value)}
                    placeholder="Auto-generated if left blank"
                    className="h-9 font-mono text-xs"
                  />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Country</Label>
                  <SearchableSelect
                    value={form.country}
                    onChange={(v) => {
                      setField("country", v);
                      if (!form.structuredAddress.country || form.structuredAddress.country === form.country) {
                        setAddressField("country", v);
                      }
                    }}
                    options={countryOptions}
                    placeholder="Select country"
                    searchPlaceholder="Search countries..."
                  />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Default Currency</Label>
                  <SearchableSelect
                    value={form.defaultCurrency}
                    onChange={(v) => setField("defaultCurrency", v)}
                    options={currencyOptions}
                    placeholder="Select currency"
                    searchPlaceholder="Search ISO currency code or name..."
                  />
                </div>

                <div className="md:col-span-2">
                  <Label className="mb-1.5 block text-xs">Company Description</Label>
                  <textarea
                    rows={4}
                    value={form.description}
                    onChange={(e) => setField("description", e.target.value)}
                    placeholder="Brief overview of the company, business focus, or internal notes..."
                    className="w-full rounded-lg border border-input bg-white px-3 py-2 text-xs outline-none transition-colors placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                  <FieldError message={errors.description} />
                </div>
              </div>
            </TabsContent>

            {/* TAB 2: Tax & Registration */}
            <TabsContent value="tax" className="space-y-5">
              <div className="rounded-lg border border-blue-100 bg-blue-50/60 px-3.5 py-2.5 text-[11px] text-blue-800">
                Tax and registration fields store business identification details for the company profile.
                {isGstCategoryRequiringGstin(form.gstCategory)
                  ? " GSTIN / UIN is required for the selected registration category."
                  : " GSTIN / UIN is optional for the selected registration category."}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label className="mb-1.5 block text-xs">GST Registration Category</Label>
                  <Select
                    value={form.gstCategory}
                    onValueChange={(v) => setField("gstCategory", (v || "UNREGISTERED") as GstCategoryValue)}
                  >
                    <SelectTrigger className="h-9 w-full bg-white text-xs">
                      <SelectValue placeholder="Select category" />
                    </SelectTrigger>
                    <SelectContent>
                      {GST_REGISTRATION_CATEGORIES.map((cat) => (
                        <SelectItem key={cat.value} value={cat.value}>
                          {cat.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">
                    GSTIN / UIN {isGstCategoryRequiringGstin(form.gstCategory) && <span className="text-red-500">*</span>}
                  </Label>
                  <Input
                    value={form.gstin}
                    onChange={(e) => setField("gstin", e.target.value.toUpperCase())}
                    placeholder="e.g., 27AAACR5055K1Z7"
                    maxLength={15}
                    className={`h-9 font-mono text-xs uppercase ${errors.gstin ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.gstin} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">PAN</Label>
                  <Input
                    value={form.pan}
                    onChange={(e) => setField("pan", e.target.value.toUpperCase())}
                    placeholder="e.g., AAACR5055K"
                    maxLength={10}
                    className={`h-9 font-mono text-xs uppercase ${errors.pan ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.pan} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Default GST Rate</Label>
                  <Select
                    value={String(form.defaultGstRate)}
                    onValueChange={(v) => setField("defaultGstRate", Number(v))}
                  >
                    <SelectTrigger className="h-9 w-full bg-white text-xs">
                      <SelectValue placeholder="Select GST rate" />
                    </SelectTrigger>
                    <SelectContent>
                      {GST_RATES.map((rate) => (
                        <SelectItem key={rate} value={String(rate)}>
                          {rate}%
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FieldError message={errors.defaultGstRate} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Date of Establishment</Label>
                  <Input
                    type="date"
                    value={form.dateOfEstablishment}
                    onChange={(e) => setField("dateOfEstablishment", e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Date of Incorporation</Label>
                  <Input
                    type="date"
                    value={form.dateOfIncorporation}
                    onChange={(e) => setField("dateOfIncorporation", e.target.value)}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2">
                  <Label className="mb-1.5 block text-xs">Registration Details</Label>
                  <textarea
                    rows={4}
                    value={form.registrationDetails}
                    onChange={(e) => setField("registrationDetails", e.target.value)}
                    placeholder="CIN, MSME / Udyam number, trade license, or other registration notes..."
                    className="w-full rounded-lg border border-input bg-white px-3 py-2 text-xs outline-none transition-colors placeholder:text-slate-400 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </div>
              </div>
            </TabsContent>

            {/* TAB 3: Contact Information */}
            <TabsContent value="contact" className="space-y-5">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div>
                  <Label className="mb-1.5 block text-xs">Primary Phone Number</Label>
                  <Input
                    value={form.phone}
                    onChange={(e) => setField("phone", e.target.value)}
                    placeholder="e.g., +91 9876543210"
                    className={`h-9 text-xs ${errors.phone ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.phone} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Email Address</Label>
                  <Input
                    type="email"
                    value={form.email}
                    onChange={(e) => setField("email", e.target.value)}
                    placeholder="e.g., info@company.com"
                    className={`h-9 text-xs ${errors.email ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.email} />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Fax Number</Label>
                  <Input
                    value={form.fax}
                    onChange={(e) => setField("fax", e.target.value)}
                    placeholder="Optional"
                    className="h-9 text-xs"
                  />
                </div>

                <div>
                  <Label className="mb-1.5 block text-xs">Website</Label>
                  <Input
                    value={form.website}
                    onChange={(e) => setField("website", e.target.value)}
                    placeholder="https://example.com"
                    className={`h-9 text-xs ${errors.website ? "border-red-500" : ""}`}
                  />
                  <FieldError message={errors.website} />
                </div>
              </div>

              <div className="border-t border-slate-200 pt-5">
                <h3 className="mb-3 text-xs font-semibold text-slate-900">Complete Business Address</h3>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <Label className="mb-1.5 block text-xs">Address Line 1</Label>
                    <Input
                      value={form.structuredAddress.line1}
                      onChange={(e) => setAddressField("line1", e.target.value)}
                      placeholder="Building / Office no., Street name"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <Label className="mb-1.5 block text-xs">Address Line 2</Label>
                    <Input
                      value={form.structuredAddress.line2}
                      onChange={(e) => setAddressField("line2", e.target.value)}
                      placeholder="Area, Landmark, Suite (optional)"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">City</Label>
                    <Input
                      value={form.structuredAddress.city}
                      onChange={(e) => setAddressField("city", e.target.value)}
                      placeholder="e.g., Nagpur"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">District</Label>
                    <Input
                      value={form.structuredAddress.district}
                      onChange={(e) => setAddressField("district", e.target.value)}
                      placeholder="e.g., Nagpur"
                      className="h-9 text-xs"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">State</Label>
                    {form.structuredAddress.country === "India" ? (
                      <SearchableSelect
                        value={form.structuredAddress.state}
                        onChange={(stateName) => {
                          const match = INDIAN_STATES.find((s) => s.name === stateName);
                          setForm((prev) => ({
                            ...prev,
                            structuredAddress: {
                              ...prev.structuredAddress,
                              state: stateName,
                              stateCode: match?.code || prev.structuredAddress.stateCode,
                            },
                          }));
                        }}
                        options={stateOptions}
                        placeholder="Select state"
                        searchPlaceholder="Search Indian states..."
                        allowClear
                        clearLabel="Clear state"
                      />
                    ) : (
                      <Input
                        value={form.structuredAddress.state}
                        onChange={(e) => setAddressField("state", e.target.value)}
                        placeholder="State / Province"
                        className="h-9 text-xs"
                      />
                    )}
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">State Code</Label>
                    <Input
                      value={form.structuredAddress.stateCode}
                      onChange={(e) => setAddressField("stateCode", e.target.value)}
                      placeholder="e.g., 27"
                      className="h-9 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">Postal Code</Label>
                    <Input
                      value={form.structuredAddress.postalCode}
                      onChange={(e) => setAddressField("postalCode", e.target.value)}
                      placeholder="e.g., 440001"
                      className="h-9 font-mono text-xs"
                    />
                  </div>

                  <div>
                    <Label className="mb-1.5 block text-xs">Country</Label>
                    <SearchableSelect
                      value={form.structuredAddress.country}
                      onChange={(v) => setAddressField("country", v)}
                      options={countryOptions}
                      placeholder="Select country"
                      searchPlaceholder="Search countries..."
                    />
                  </div>
                </div>
              </div>
            </TabsContent>

            {/* TAB 4: Bank Accounts */}
            <TabsContent value="banks" className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-xs font-semibold text-slate-900">Company Bank Accounts</h3>
                  <p className="text-[11px] text-slate-500">
                    Account numbers are encrypted at rest and masked in listings. Only one account can be set as default.
                  </p>
                </div>
                <Button type="button" size="sm" onClick={openAddBank} className="h-8 text-xs">
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Bank Account
                </Button>
              </div>

              {bankAccounts.length === 0 ? (
                <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50/60 px-6 py-10 text-center">
                  <Landmark className="mx-auto h-8 w-8 text-slate-300" />
                  <p className="mt-2 text-xs font-medium text-slate-700">No bank accounts added yet</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Add one or more company bank accounts. The first account is automatically marked as default.
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={openAddBank} className="mt-3 h-8 text-xs">
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Add First Bank Account
                  </Button>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200">
                  <table className="w-full border-collapse text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                      <tr>
                        <th className="border-r border-slate-200 px-3 py-2.5">Account Holder</th>
                        <th className="border-r border-slate-200 px-3 py-2.5">Bank</th>
                        <th className="border-r border-slate-200 px-3 py-2.5">Branch</th>
                        <th className="border-r border-slate-200 px-3 py-2.5">Account Number</th>
                        <th className="border-r border-slate-200 px-3 py-2.5">IFSC</th>
                        <th className="border-r border-slate-200 px-3 py-2.5">Type</th>
                        <th className="border-r border-slate-200 px-3 py-2.5 text-center">Status</th>
                        <th className="w-[150px] whitespace-nowrap px-3 py-2.5 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {bankAccounts.map((acc) => (
                        <tr key={acc._id} className="hover:bg-slate-50">
                          <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-900">
                            {acc.accountHolderName}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-800">
                            {acc.bankName}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-slate-600">
                            {acc.branchName || "—"}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-700">
                            <div className="inline-flex items-center gap-1.5 whitespace-nowrap">
                              <span>
                                {revealedAccounts[acc._id] ||
                                  acc.accountNumberMasked ||
                                  maskAccountNumber(acc.accountNumberLast4)}
                              </span>
                              <button
                                type="button"
                                onClick={() => toggleRevealAccount(acc)}
                                disabled={revealingAccountId === acc._id}
                                title={revealedAccounts[acc._id] ? "Hide account number" : "View account number"}
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                              >
                                {revealingAccountId === acc._id ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : revealedAccounts[acc._id] ? (
                                  <EyeOff className="h-3.5 w-3.5" />
                                ) : (
                                  <Eye className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-700">
                            {acc.ifscCode}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-slate-600">
                            {BANK_ACCOUNT_TYPE_LABELS[acc.accountType] || acc.accountType}
                          </td>
                          <td className="border-r border-slate-200 px-3 py-2.5 text-center">
                            {acc.isDefault ? (
                              <Badge className="bg-emerald-600 text-[10px] hover:bg-emerald-600">
                                <Star className="mr-1 h-2.5 w-2.5 fill-current" /> Default
                              </Badge>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setDefaultBank(acc)}
                                className="text-[11px] font-medium text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
                              >
                                Set default
                              </button>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-center">
                            <div className="inline-flex items-center justify-center gap-1.5">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2"
                                onClick={() => openEditBank(acc)}
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-7 px-2 text-red-600 hover:text-red-700"
                                onClick={() => setDeleteBankTarget(acc)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </TabsContent>
          </div>

          {/* Footer Navigation Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50/70 px-4 py-3 sm:px-6 rounded-b-xl">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={goPrev}
                disabled={currentTabIndex === 0}
                className="h-8 text-xs"
              >
                <ChevronLeft className="mr-1 h-3.5 w-3.5" /> Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={goNext}
                disabled={currentTabIndex === TABS.length - 1}
                className="h-8 text-xs"
              >
                Next <ChevronRight className="ml-1 h-3.5 w-3.5" />
              </Button>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={handleCancelClick} className="h-8 text-xs">
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saving} className="h-8 text-xs">
                {saving ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                )}
                {mode === "edit" ? "Update Company" : "Save Company"}
              </Button>
            </div>
          </div>
        </Tabs>
      </form>

      {/* Breadcrumb back link */}
      <div className="text-xs text-slate-400">
        <Link href="/dashboard/deals/company" className="hover:text-slate-600 hover:underline">
          ← Back to Company List
        </Link>
      </div>

      {/* Add / Edit Bank Account Modal */}
      <Dialog open={bankDialogOpen} onOpenChange={setBankDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingBankId ? "Edit Bank Account" : "Add Bank Account"}</DialogTitle>
            <DialogDescription className="text-xs">
              {mode === "edit" && editingBankId
                ? "Leave account number blank to keep the existing encrypted account number."
                : "Bank account numbers are encrypted before storage and masked in listings."}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Label className="mb-1 block text-xs">Account Holder Name *</Label>
              <Input
                value={bankForm.accountHolderName}
                onChange={(e) => setBankForm((p) => ({ ...p, accountHolderName: e.target.value }))}
                placeholder="e.g., NovaTech Solutions Pvt. Ltd."
                className={bankErrors.accountHolderName ? "border-red-500 h-9 text-xs" : "h-9 text-xs"}
              />
              <FieldError message={bankErrors.accountHolderName} />
            </div>

            <div>
              <Label className="mb-1 block text-xs">Bank Name *</Label>
              <Input
                value={bankForm.bankName}
                onChange={(e) => setBankForm((p) => ({ ...p, bankName: e.target.value }))}
                placeholder="e.g., HDFC Bank"
                className={bankErrors.bankName ? "border-red-500 h-9 text-xs" : "h-9 text-xs"}
              />
              <FieldError message={bankErrors.bankName} />
            </div>

            <div>
              <Label className="mb-1 block text-xs">Branch Name</Label>
              <Input
                value={bankForm.branchName}
                onChange={(e) => setBankForm((p) => ({ ...p, branchName: e.target.value }))}
                placeholder="e.g., Dharampeth Branch"
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="mb-1 block text-xs">
                Account Number {!(mode === "edit" && editingBankId) && "*"}
              </Label>
              <Input
                value={bankForm.accountNumber}
                onChange={(e) => setBankForm((p) => ({ ...p, accountNumber: e.target.value.replace(/\D/g, "") }))}
                placeholder={mode === "edit" && editingBankId ? "Leave blank to keep current" : "Digits only"}
                inputMode="numeric"
                className={bankErrors.accountNumber ? "border-red-500 h-9 font-mono text-xs" : "h-9 font-mono text-xs"}
              />
              <FieldError message={bankErrors.accountNumber} />
            </div>

            <div>
              <Label className="mb-1 block text-xs">
                Confirm Account Number {!(mode === "edit" && editingBankId) && "*"}
              </Label>
              <Input
                value={bankForm.confirmAccountNumber}
                onChange={(e) =>
                  setBankForm((p) => ({ ...p, confirmAccountNumber: e.target.value.replace(/\D/g, "") }))
                }
                placeholder="Re-enter account number"
                inputMode="numeric"
                className={
                  bankErrors.confirmAccountNumber ? "border-red-500 h-9 font-mono text-xs" : "h-9 font-mono text-xs"
                }
              />
              <FieldError message={bankErrors.confirmAccountNumber} />
            </div>

            <div>
              <Label className="mb-1 block text-xs">IFSC Code *</Label>
              <Input
                value={bankForm.ifscCode}
                onChange={(e) => setBankForm((p) => ({ ...p, ifscCode: e.target.value.toUpperCase() }))}
                placeholder="e.g., HDFC0001234"
                maxLength={11}
                className={
                  bankErrors.ifscCode ? "border-red-500 h-9 font-mono text-xs uppercase" : "h-9 font-mono text-xs uppercase"
                }
              />
              <FieldError message={bankErrors.ifscCode} />
            </div>

            <div>
              <Label className="mb-1 block text-xs">Account Type</Label>
              <Select
                value={bankForm.accountType}
                onValueChange={(v) => setBankForm((p) => ({ ...p, accountType: (v || "CURRENT") as BankAccountTypeValue }))}
              >
                <SelectTrigger className="h-9 w-full bg-white text-xs">
                  <SelectValue placeholder="Select type" />
                </SelectTrigger>
                <SelectContent>
                  {BANK_ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t.value} value={t.value}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-slate-700 sm:col-span-2">
              <input
                type="checkbox"
                checked={bankForm.isDefault}
                onChange={(e) => setBankForm((p) => ({ ...p, isDefault: e.target.checked }))}
                className="h-4 w-4 rounded border-slate-300"
              />
              <span>Set as default bank account</span>
            </label>
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setBankDialogOpen(false)}>
              Cancel
            </Button>
            <Button type="button" size="sm" onClick={saveBankAccount} disabled={bankSaving}>
              {bankSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              {editingBankId ? "Update Account" : "Save Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Bank Account Confirmation */}
      <Dialog open={Boolean(deleteBankTarget)} onOpenChange={(o) => !o && setDeleteBankTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Remove Bank Account</DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to remove{" "}
              <strong className="text-slate-900">{deleteBankTarget?.bankName}</strong> (
              <span className="font-mono">{deleteBankTarget?.accountNumberMasked}</span>)?
              {deleteBankTarget?.isDefault && bankAccounts.length > 1
                ? " Another active account will automatically become the default."
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setDeleteBankTarget(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-red-600 hover:bg-red-700"
              onClick={confirmDeleteBank}
              disabled={bankDeleting}
            >
              {bankDeleting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unsaved Changes Cancel Confirmation */}
      <Dialog open={confirmCancelOpen} onOpenChange={setConfirmCancelOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Discard unsaved changes?</DialogTitle>
            <DialogDescription className="text-xs">
              You have unsaved changes in this company profile. Leaving now will discard them.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirmCancelOpen(false)}>
              Keep Editing
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-red-600 hover:bg-red-700"
              onClick={() => router.push("/dashboard/deals/company")}
            >
              Discard Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
