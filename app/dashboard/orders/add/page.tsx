"use client";

import { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, CheckSquare, Package, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface StandardFieldDef {
  fieldKey: string;
  label: string;
  type?: string;
  required: boolean;
  defaultValue?: string;
}

interface CustomFieldDef {
  key: string;
  label: string;
  type: string;
  required: boolean;
  options?: string[];
}

interface ActiveFormTemplate {
  _id: string;
  departmentHeadId?: string | null;
  departmentHeadName?: string;
  department?: string;
  inventoryTypeName: string;
  standardFields?: StandardFieldDef[];
  customFields?: CustomFieldDef[];
}

function AddProductFormInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const formId = searchParams.get("formId") ?? "";
  const departmentHeadId = searchParams.get("departmentHeadId") ?? "";
  const inventoryTypeParam = searchParams.get("inventoryType") ?? "";

  const [stdValues, setStdValues] = useState<Record<string, string>>({});
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [gstPercent, setGstPercent] = useState("18");
  const [saving, setSaving] = useState(false);

  const { data: formsData, isLoading } = useQuery<{
    data: ActiveFormTemplate[];
    effectiveDepartmentHeadId?: string | null;
  }>({
    queryKey: ["inv-active-form-page", departmentHeadId],
    queryFn: async () => {
      const qs = new URLSearchParams({ kind: "active_form" });
      if (departmentHeadId) qs.set("departmentHeadId", departmentHeadId);
      const res = await fetch(`/api/v1/inventory/config?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load form template");
      return res.json();
    },
  });

  const { data: productTypesData } = useQuery<{
    data: Array<{ _id: string; displayName: string }>;
  }>({
    queryKey: ["inv-product-types"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/config?kind=product_type");
      if (!res.ok) return { data: [] };
      return res.json();
    },
  });

  const form = useMemo(() => {
    const list = formsData?.data ?? [];
    if (formId) {
      const byId = list.find((f) => f._id === formId);
      if (byId) return byId;
    }
    if (inventoryTypeParam) {
      const byName = list.find(
        (f) => f.inventoryTypeName.toLowerCase() === inventoryTypeParam.toLowerCase()
      );
      if (byName) return byName;
    }
    return list[0] ?? null;
  }, [formsData, formId, inventoryTypeParam]);

  const productTypes = productTypesData?.data ?? [];
  const standardFields = form?.standardFields ?? [];
  const customFields = form?.customFields ?? [];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const uniqueId =
        stdValues.uniqueId?.trim() ||
        `SKU-${Date.now().toString().slice(-6)}`;
      const productName =
        stdValues.productName?.trim() ||
        customValues.productName?.trim() ||
        `${form?.inventoryTypeName ?? "Product"} Item`;

      const extraStd: Record<string, unknown> = {};
      for (const sf of standardFields) {
        if (
          !["uniqueId", "productName", "productType", "costPrice", "sellingPrice", "quantity"].includes(
            sf.fieldKey
          ) &&
          stdValues[sf.fieldKey] !== undefined
        ) {
          extraStd[sf.fieldKey] = stdValues[sf.fieldKey];
        }
      }

      const res = await fetch("/api/v1/inventory/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uniqueId,
          productName,
          productType: stdValues.productType || productTypes[0]?.displayName || "General",
          inventoryType: form?.inventoryTypeName || inventoryTypeParam || "Standard",
          departmentHeadId:
            departmentHeadId ||
            (form?.departmentHeadId ? String(form.departmentHeadId) : null),
          quantity: Math.max(0, Number(stdValues.quantity ?? 0)),
          costPrice: Math.max(0, Number(stdValues.costPrice ?? 0)),
          sellingPrice: Math.max(0, Number(stdValues.sellingPrice ?? 0)),
          gstPercent: Math.max(0, Number(gstPercent) || 18),
          customValues: { ...extraStd, ...customValues },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to create product");
        return;
      }
      toast.success("Product added successfully");
      await queryClient.invalidateQueries({ queryKey: ["inv-products"] });
      router.push("/dashboard/orders");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Link
            href="/dashboard/orders"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Product List
          </Link>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <Package className="h-5 w-5 text-[#2874f0]" />
              Add Product — {form?.inventoryTypeName || inventoryTypeParam || "Inventory"}
            </h1>
            {form?.departmentHeadName && (
              <Badge className="bg-slate-900 text-white text-xs gap-1">
                <UserCheck className="h-3 w-3" />
                {form.departmentHeadName}
                {form.department ? ` · ${form.department}` : ""}
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Dynamic form configured for this department&apos;s selected Inventory Type.
          </p>
        </div>
      </div>

      {isLoading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
          Loading department form...
        </div>
      ) : !form ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center space-y-3">
          <p className="text-sm font-medium text-slate-800">
            No form template found for this Department / Inventory Type.
          </p>
          <Link href="/dashboard/orders">
            <Button variant="outline" size="sm">
              Return to Product List
            </Button>
          </Link>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-xl border border-slate-200 bg-white p-6 space-y-6"
        >
          {/* Standard Fields */}
          {standardFields.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 border-b pb-2">
                Standard Fields ({standardFields.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {standardFields.map((sf) => {
                  const val = stdValues[sf.fieldKey] ?? sf.defaultValue ?? "";
                  const t = (sf.type || "text").toLowerCase();

                  if (sf.fieldKey === "productType") {
                    return (
                      <div key={sf.fieldKey} className="space-y-1.5">
                        <Label>
                          {sf.label} {sf.required ? <span className="text-rose-500">*</span> : null}
                        </Label>
                        {productTypes.length > 0 ? (
                          <Select
                            value={val}
                            onValueChange={(v) =>
                              setStdValues((prev) => ({ ...prev, [sf.fieldKey]: v ?? "" }))
                            }
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Select Product Type">
                                {val || "Select Product Type"}
                              </SelectValue>
                            </SelectTrigger>
                            <SelectContent>
                              {productTypes.map((pt) => (
                                <SelectItem key={pt._id} value={pt.displayName}>
                                  {pt.displayName}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        ) : (
                          <Input
                            value={val}
                            onChange={(e) =>
                              setStdValues((prev) => ({ ...prev, [sf.fieldKey]: e.target.value }))
                            }
                            placeholder="e.g. General"
                            required={sf.required}
                          />
                        )}
                      </div>
                    );
                  }

                  return (
                    <div key={sf.fieldKey} className="space-y-1.5">
                      <Label>
                        {sf.label} {sf.required ? <span className="text-rose-500">*</span> : null}
                      </Label>
                      <Input
                        type={t === "number" ? "number" : t === "image" ? "url" : "text"}
                        value={val}
                        onChange={(e) =>
                          setStdValues((prev) => ({ ...prev, [sf.fieldKey]: e.target.value }))
                        }
                        placeholder={
                          t === "image"
                            ? "Image URL (optional)"
                            : `Enter ${sf.label}`
                        }
                        required={sf.required}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Custom Fields */}
          {customFields.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 border-b pb-2">
                Custom Fields ({customFields.length})
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {customFields.map((cf) => {
                  const val = customValues[cf.key] ?? "";
                  return (
                    <div key={cf.key} className="space-y-1.5">
                      <Label>
                        {cf.label} {cf.required ? <span className="text-rose-500">*</span> : null}
                      </Label>
                      {cf.type === "select" && (cf.options?.length ?? 0) > 0 ? (
                        <Select
                          value={val}
                          onValueChange={(v) =>
                            setCustomValues((prev) => ({ ...prev, [cf.key]: v ?? "" }))
                          }
                        >
                          <SelectTrigger>
                            <SelectValue placeholder={`Select ${cf.label}`}>
                              {val || `Select ${cf.label}`}
                            </SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {(cf.options ?? []).map((opt) => (
                              <SelectItem key={opt} value={opt}>
                                {opt}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : cf.type === "textarea" ? (
                        <textarea
                          value={val}
                          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                            setCustomValues((prev) => ({ ...prev, [cf.key]: e.target.value }))
                          }
                          required={cf.required}
                          rows={3}
                          className="flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm"
                        />
                      ) : cf.type === "checkbox" ? (
                        <label className="flex items-center gap-2 text-xs text-slate-700 pt-1">
                          <input
                            type="checkbox"
                            checked={val === "true"}
                            onChange={(e) =>
                              setCustomValues((prev) => ({
                                ...prev,
                                [cf.key]: e.target.checked ? "true" : "false",
                              }))
                            }
                          />
                          <CheckSquare className="h-3.5 w-3.5 text-slate-500" />
                          Enable {cf.label}
                        </label>
                      ) : (
                        <Input
                          type={
                            cf.type === "number" ||
                            cf.type === "date" ||
                            cf.type === "email" ||
                            cf.type === "tel"
                              ? cf.type
                              : "text"
                          }
                          value={val}
                          onChange={(e) =>
                            setCustomValues((prev) => ({ ...prev, [cf.key]: e.target.value }))
                          }
                          required={cf.required}
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t">
            <Link href="/dashboard/orders">
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </Link>
            <Button
              type="submit"
              disabled={saving}
              className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
            >
              {saving ? "Submitting..." : "Submit Product"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

export default function AddProductDynamicPage() {
  return (
    <Suspense
      fallback={
        <div className="p-6 text-sm text-slate-500">Loading form...</div>
      }
    >
      <AddProductFormInner />
    </Suspense>
  );
}
