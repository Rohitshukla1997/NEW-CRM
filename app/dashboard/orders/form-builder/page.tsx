"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ListChecks,
  Pencil,
  Plus,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";

interface StandardFieldDef {
  fieldKey: string;
  label: string;
  type?: string;
  required: boolean;
  defaultValue: string;
}

interface CustomFieldDef {
  key: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}

interface FormConfigItem {
  _id: string;
  directorId?: string | null;
  directorName?: string;
  departmentHeadId?: string | null;
  departmentHeadName: string;
  department: string;
  orgUnitName: string;
  inventoryTypeName: string;
  standardFields: StandardFieldDef[];
  customFields: CustomFieldDef[];
}

interface DirectorOption {
  id: string;
  name: string;
  email: string;
}

interface DeptHeadOption {
  id: string;
  name: string;
  email: string;
  department: string;
  orgUnitId: string;
  orgUnitName: string;
  directorId: string;
}

const AVAILABLE_STANDARD_FIELDS: Array<{
  fieldKey: string;
  label: string;
  type: string;
  isSystem: boolean;
}> = [
  { fieldKey: "productName", label: "Product Name", type: "Text", isSystem: true },
  { fieldKey: "productType", label: "Product Type", type: "Select", isSystem: true },
  { fieldKey: "uniqueId", label: "SKU / Unique Item ID", type: "Text", isSystem: true },
  { fieldKey: "costPrice", label: "Cost Price", type: "Number", isSystem: true },
  { fieldKey: "sellingPrice", label: "Selling Price", type: "Number", isSystem: true },
  { fieldKey: "quantity", label: "Available Quantity", type: "Number", isSystem: true },
  { fieldKey: "productImage", label: "Product Image", type: "Image", isSystem: false },
  { fieldKey: "minStockLevel", label: "Minimum Stock Level", type: "Number", isSystem: false },
  { fieldKey: "BarcodeNumber", label: "BarcodeNumber", type: "Text", isSystem: false },
];

const CUSTOM_FIELD_TYPES = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "select", label: "Select (Dropdown)" },
  { value: "date", label: "Date" },
  { value: "email", label: "Email" },
  { value: "tel", label: "Phone" },
  { value: "textarea", label: "Textarea" },
  { value: "checkbox", label: "Checkbox" },
];

export default function FormBuilderPage() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingConfig, setEditingConfig] = useState<FormConfigItem | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  // Step 1 selections
  const [directorId, setDirectorId] = useState("");
  const [deptHeadId, setDeptHeadId] = useState("");
  const [inventoryTypeName, setInventoryTypeName] = useState("");

  // Step 2 fields
  const [standardFields, setStandardFields] = useState<StandardFieldDef[]>([]);
  const [customFields, setCustomFields] = useState<CustomFieldDef[]>([]);
  const [newLabel, setNewLabel] = useState("");
  const [newType, setNewType] = useState("text");
  const [newRequired, setNewRequired] = useState(false);
  const [newOptions, setNewOptions] = useState("");
  const [saving, setSaving] = useState(false);

  const [dirSearch, setDirSearch] = useState("");
  const [headSearch, setHeadSearch] = useState("");
  const [invTypeSearch, setInvTypeSearch] = useState("");
  const [fieldTypeSearch, setFieldTypeSearch] = useState("");
  const noopFetchNext = useCallback(() => {}, []);

  const { data, isLoading } = useQuery<{
    data: FormConfigItem[];
    directors: DirectorOption[];
    departmentHeads: DeptHeadOption[];
    isSuperAdmin?: boolean;
  }>({
    queryKey: ["inv-form-configs", search],
    queryFn: async () => {
      const qs = new URLSearchParams({ kind: "form_config", search });
      const res = await fetch(`/api/v1/inventory/config?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load form configs");
      return res.json();
    },
  });

  // Fetch live created Inventory Types from API when Department Head is selected
  const { data: invTypesData, isFetching: loadingInvTypes } = useQuery<{
    data: Array<{ _id: string; inventoryTypeName: string }>;
  }>({
    queryKey: ["inv-types", deptHeadId, invTypeSearch],
    enabled: wizardOpen && Boolean(deptHeadId),
    staleTime: 0,
    queryFn: async () => {
      const qs = new URLSearchParams({
        kind: "inventory_type",
        ...(invTypeSearch ? { search: invTypeSearch } : {}),
      });
      const res = await fetch(`/api/v1/inventory/config?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load inventory types");
      return res.json();
    },
  });

  const configs = data?.data ?? [];
  const directors = data?.directors ?? [];
  const deptHeads = data?.departmentHeads ?? [];
  const isSuperAdmin = data?.isSuperAdmin ?? false;
  const invTypes = (invTypesData?.data ?? []).map((t) => t.inventoryTypeName);

  const filteredDeptHeads = useMemo(() => {
    if (!directorId) return [];
    if (directorId === "ALL") return deptHeads;
    const direct = deptHeads.filter((h) => h.directorId === directorId);
    return direct.length > 0 ? direct : deptHeads;
  }, [directorId, deptHeads]);

  const openAddWizard = () => {
    setEditingConfig(null);
    setStep(1);
    setDirectorId("");
    setDeptHeadId("");
    setInventoryTypeName("");
    setStandardFields([]);
    setCustomFields([]);
    setNewLabel("");
    setNewType("text");
    setNewRequired(false);
    setNewOptions("");
    setWizardOpen(true);
  };

  const openEditWizard = (cfg: FormConfigItem) => {
    setEditingConfig(cfg);
    setStep(2);
    setDirectorId(cfg.directorId ? String(cfg.directorId) : "ALL");
    setDeptHeadId(cfg.departmentHeadId ? String(cfg.departmentHeadId) : "");
    setInventoryTypeName(cfg.inventoryTypeName);
    setStandardFields(cfg.standardFields ?? []);
    setCustomFields(cfg.customFields ?? []);
    setWizardOpen(true);
  };

  const handleToggleStandardField = (sf: (typeof AVAILABLE_STANDARD_FIELDS)[number]) => {
    const exists = standardFields.some((f) => f.fieldKey === sf.fieldKey);
    if (exists) {
      setStandardFields((prev) => prev.filter((f) => f.fieldKey !== sf.fieldKey));
    } else {
      setStandardFields((prev) => [
        ...prev,
        {
          fieldKey: sf.fieldKey,
          label: sf.label,
          type: sf.type.toLowerCase(),
          required: sf.isSystem,
          defaultValue: "",
        },
      ]);
    }
  };

  const handleAddCustomField = () => {
    if (!newLabel.trim()) {
      toast.error("Enter a field label");
      return;
    }
    const key = newLabel.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (customFields.some((f) => f.key === key)) {
      toast.error("Field already added");
      return;
    }
    setCustomFields((prev) => [
      ...prev,
      {
        key,
        label: newLabel.trim(),
        type: newType,
        required: newRequired,
        options:
          newType === "select"
            ? newOptions.split(",").map((o) => o.trim()).filter(Boolean)
            : [],
      },
    ]);
    setNewLabel("");
    setNewOptions("");
    setNewRequired(false);
  };

  const handleSubmitForm = async () => {
    if (standardFields.length === 0 && customFields.length === 0) {
      toast.error("Please add at least one standard or custom field");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/inventory/config", {
        method: editingConfig ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingConfig
            ? {
                kind: "form_config",
                id: editingConfig._id,
                standardFields,
                customFields,
              }
            : {
                kind: "form_config",
                directorId: directorId === "ALL" ? "" : directorId,
                departmentHeadId: deptHeadId,
                inventoryTypeName,
                standardFields,
                customFields,
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save form configuration");
        return;
      }
      toast.success(editingConfig ? "Inventory form updated" : "Inventory form created");
      setWizardOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["inv-form-configs"] });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this form configuration?")) return;
    const res = await fetch(`/api/v1/inventory/config?kind=form_config&id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Only L0–L1 can delete");
      return;
    }
    toast.success("Form deleted");
    await queryClient.invalidateQueries({ queryKey: ["inv-form-configs"] });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ListChecks className="h-5 w-5 text-[#2874f0]" />
            Form Builder (SuperAdmin Only)
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Select Director → Department Head (L4) → Inventory Type, then configure Standard &amp; Custom fields.
          </p>
        </div>

        {isSuperAdmin && (
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={openAddWizard}
          >
            <Plus className="h-4 w-4" />
            Add Form
          </Button>
        )}
      </div>

      {/* Search */}
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by Director, Department Head, Department, or Inventory Type..."
          className="max-w-sm h-9 text-xs"
        />
      </div>

      {/* CRUD Table */}
      <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Director (L1)</th>
                <th className="px-4 py-3 text-left font-semibold">Department Head (L4)</th>
                <th className="px-4 py-3 text-left font-semibold">Inventory Type</th>
                <th className="px-4 py-3 text-left font-semibold">Fields</th>
                <th className="px-4 py-3 text-center font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-slate-500 text-xs">
                    Loading form configurations...
                  </td>
                </tr>
              ) : configs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">
                    No inventory forms configured yet. Click <strong>Add Form</strong> to create one.
                  </td>
                </tr>
              ) : (
                configs.map((cfg) => (
                  <tr key={cfg._id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {cfg.directorName || "All Directors"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-xs bg-slate-900 text-white border-slate-900 gap-1">
                          <UserCheck className="h-3 w-3" />
                          {cfg.departmentHeadName || "Default"}
                        </Badge>
                        {cfg.department && (
                          <span className="text-xs text-slate-500">{cfg.department}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900 text-xs">
                      {cfg.inventoryTypeName}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {(cfg.standardFields?.length ?? 0)} Standard · {(cfg.customFields?.length ?? 0)} Custom
                    </td>
                    <td className="px-4 py-3">
                      {isSuperAdmin ? (
                        <div className="flex items-center justify-center gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-slate-600 hover:text-slate-900"
                            onClick={() => openEditWizard(cfg)}
                            title="Edit Form"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-7 w-7 text-rose-600 hover:bg-rose-50"
                            onClick={() => handleDelete(cfg._id)}
                            title="Delete Form"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400 flex justify-center">View Only</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2-Step Add / Edit Form Wizard Modal */}
      <Dialog open={wizardOpen} onOpenChange={setWizardOpen}>
        <DialogContent className={step === 1 ? "sm:max-w-[480px]" : "sm:max-w-[880px] max-h-[90vh] overflow-y-auto"}>
          <DialogHeader>
            <DialogTitle>
              {editingConfig
                ? `Edit Form — ${editingConfig.inventoryTypeName}`
                : step === 1
                  ? "Step 1: Select Director, Department Head & Inventory Type"
                  : `Step 2: Configure Fields (${inventoryTypeName})`}
            </DialogTitle>
            <DialogDescription>
              {step === 1
                ? "Choose the hierarchy scope and inventory type before adding fields."
                : "Click any Available Standard Field to add it, or create custom input fields."}
            </DialogDescription>
          </DialogHeader>

          {step === 1 ? (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <Label>1. Select Director (Level 1)</Label>
                <InfiniteScrollSelect
                  value={directorId}
                  onChange={(v) => {
                    setDirectorId(v);
                    setDeptHeadId("");
                    setInventoryTypeName("");
                  }}
                  placeholder="Select Director"
                  onSearchChange={setDirSearch}
                  fetchNextPage={noopFetchNext}
                  options={[
                    { value: "ALL", label: "All Directors" },
                    ...directors
                      .filter(
                        (d) =>
                          !dirSearch ||
                          d.name.toLowerCase().includes(dirSearch.toLowerCase()) ||
                          d.email.toLowerCase().includes(dirSearch.toLowerCase())
                      )
                      .map((d) => ({ value: d.id, label: `${d.name} (${d.email})` })),
                  ]}
                  selectedLabel={
                    directorId === "ALL"
                      ? "All Directors"
                      : directors.find((d) => d.id === directorId)?.name
                  }
                />
              </div>

              {directorId && (
                <div className="space-y-1.5">
                  <Label>2. Select Department Head (Level 4)</Label>
                  <InfiniteScrollSelect
                    value={deptHeadId}
                    onChange={(v) => {
                      setDeptHeadId(v);
                      setInventoryTypeName("");
                    }}
                    placeholder="Select Department Head"
                    onSearchChange={setHeadSearch}
                    fetchNextPage={noopFetchNext}
                    options={filteredDeptHeads
                      .filter(
                        (h) =>
                          !headSearch ||
                          h.name.toLowerCase().includes(headSearch.toLowerCase()) ||
                          h.department.toLowerCase().includes(headSearch.toLowerCase())
                      )
                      .map((h) => ({
                        value: h.id,
                        label: `${h.name} · ${h.department}${h.orgUnitName ? ` (${h.orgUnitName})` : ""}`,
                      }))}
                    selectedLabel={(() => {
                      const h = filteredDeptHeads.find((x) => x.id === deptHeadId);
                      return h ? `${h.name} · ${h.department}` : undefined;
                    })()}
                  />
                </div>
              )}

              {deptHeadId && (
                <div className="space-y-1.5">
                  <Label>3. Select Inventory Type</Label>
                  <InfiniteScrollSelect
                    value={inventoryTypeName}
                    onChange={(v) => setInventoryTypeName(v)}
                    placeholder="Select Inventory Type"
                    onSearchChange={setInvTypeSearch}
                    isLoading={loadingInvTypes}
                    fetchNextPage={noopFetchNext}
                    options={invTypes.map((t) => ({ value: t, label: t }))}
                    selectedLabel={inventoryTypeName || undefined}
                  />
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button type="button" variant="outline" onClick={() => setWizardOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={!directorId || !deptHeadId || !inventoryTypeName}
                  onClick={() => setStep(2)}
                  className="bg-[#1e2330] text-white gap-1.5"
                >
                  Next <ArrowRight className="h-4 w-4" />
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left: Available Standard Fields (matching screenshot) */}
                <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Available Standard Fields
                    </h3>
                    <p className="text-xs text-slate-500">
                      Click to add fields to your form
                    </p>
                  </div>

                  <div className="space-y-2 max-h-[340px] overflow-y-auto pr-1">
                    {AVAILABLE_STANDARD_FIELDS.map((sf) => {
                      const added = standardFields.some((f) => f.fieldKey === sf.fieldKey);
                      return (
                        <button
                          key={sf.fieldKey}
                          type="button"
                          onClick={() => handleToggleStandardField(sf)}
                          className={`w-full text-left rounded-lg border px-3 py-2.5 transition flex items-center justify-between ${
                            added
                              ? "border-blue-500 bg-blue-50/50"
                              : "border-slate-200 bg-white hover:border-slate-300"
                          }`}
                        >
                          <div className="space-y-1">
                            <p className="text-xs font-semibold text-slate-900">
                              {sf.label}
                            </p>
                            <div className="flex items-center gap-1.5">
                              <span className="inline-block rounded-full bg-slate-600 text-white px-2 py-0.5 text-[10px] font-medium">
                                {sf.type}
                              </span>
                              {sf.isSystem && (
                                <span className="inline-block rounded-full bg-blue-500 text-white px-2 py-0.5 text-[10px] font-medium">
                                  System
                                </span>
                              )}
                            </div>
                          </div>
                          {added && <Check className="h-4 w-4 text-blue-600 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right: Selected Fields & Custom Input Builder */}
                <div className="space-y-4">
                  <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Add Custom Input Field
                    </h3>
                    <div className="grid grid-cols-2 gap-2">
                      <Input
                        value={newLabel}
                        onChange={(e) => setNewLabel(e.target.value)}
                        placeholder="Field Label (e.g. Warranty)"
                        className="h-8 text-xs"
                      />
                      <InfiniteScrollSelect
                        value={newType}
                        onChange={(v) => setNewType(v || "text")}
                        placeholder="Field Type"
                        onSearchChange={setFieldTypeSearch}
                        fetchNextPage={noopFetchNext}
                        options={CUSTOM_FIELD_TYPES.filter(
                          (ct) =>
                            !fieldTypeSearch ||
                            ct.label.toLowerCase().includes(fieldTypeSearch.toLowerCase())
                        ).map((ct) => ({ value: ct.value, label: ct.label }))}
                        selectedLabel={
                          CUSTOM_FIELD_TYPES.find((ct) => ct.value === newType)?.label
                        }
                      />
                    </div>
                    {newType === "select" && (
                      <Input
                        value={newOptions}
                        onChange={(e) => setNewOptions(e.target.value)}
                        placeholder="Options (comma separated)"
                        className="h-8 text-xs"
                      />
                    )}
                    <div className="flex items-center justify-between">
                      <label className="flex items-center gap-1.5 text-xs text-slate-700">
                        <input
                          type="checkbox"
                          checked={newRequired}
                          onChange={(e) => setNewRequired(e.target.checked)}
                        />
                        Required
                      </label>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1"
                        onClick={handleAddCustomField}
                      >
                        <Plus className="h-3.5 w-3.5" /> Add Field
                      </Button>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-200 p-3.5 space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Selected Form Fields ({standardFields.length + customFields.length})
                    </h3>
                    <div className="space-y-1.5 max-h-[210px] overflow-y-auto">
                      {standardFields.length === 0 && customFields.length === 0 ? (
                        <p className="text-xs text-slate-400">
                          Click standard fields on the left or add custom fields above.
                        </p>
                      ) : (
                        <>
                          {standardFields.map((sf) => (
                            <div
                              key={sf.fieldKey}
                              className="flex items-center justify-between rounded border bg-slate-50 px-2.5 py-1.5 text-xs"
                            >
                              <span>
                                <strong>{sf.label}</strong>{" "}
                                <span className="text-slate-500">({sf.type || "text"})</span>
                              </span>
                              <div className="flex items-center gap-2">
                                <label className="flex items-center gap-1 text-[11px]">
                                  <input
                                    type="checkbox"
                                    checked={sf.required}
                                    onChange={(e) =>
                                      setStandardFields((prev) =>
                                        prev.map((x) =>
                                          x.fieldKey === sf.fieldKey
                                            ? { ...x, required: e.target.checked }
                                            : x
                                        )
                                      )
                                    }
                                  />
                                  Req
                                </label>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setStandardFields((prev) =>
                                      prev.filter((x) => x.fieldKey !== sf.fieldKey)
                                    )
                                  }
                                  className="text-rose-600"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          ))}
                          {customFields.map((cf) => (
                            <div
                              key={cf.key}
                              className="flex items-center justify-between rounded border border-blue-200 bg-blue-50/40 px-2.5 py-1.5 text-xs"
                            >
                              <span>
                                <strong>{cf.label}</strong>{" "}
                                <span className="text-slate-500">({cf.type})</span>
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setCustomFields((prev) => prev.filter((x) => x.key !== cf.key))
                                }
                                className="text-rose-600"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <DialogFooter className="flex items-center justify-between">
                {!editingConfig ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(1)}
                    className="gap-1.5 mr-auto"
                  >
                    <ArrowLeft className="h-4 w-4" /> Back
                  </Button>
                ) : (
                  <div />
                )}
                <div className="flex gap-2">
                  <Button type="button" variant="outline" onClick={() => setWizardOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={saving}
                    onClick={handleSubmitForm}
                    className="bg-[#1e2330] text-white"
                  >
                    {saving ? "Submitting..." : "Submit Form"}
                  </Button>
                </div>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
