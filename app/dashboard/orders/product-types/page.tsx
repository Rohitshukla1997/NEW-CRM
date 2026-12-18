"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Layers, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface ProductTypeItem {
  _id: string;
  displayName: string;
  slug: string;
  description: string;
}

export default function ProductTypePage() {
  const queryClient = useQueryClient();
  const [displayName, setDisplayName] = useState("");
  const [description, setDescription] = useState("");

  const { data, isLoading } = useQuery<{ data: ProductTypeItem[] }>({
    queryKey: ["inv-product-types"],
    queryFn: async () => {
      const res = await fetch("/api/v1/inventory/config?kind=product_type");
      if (!res.ok) throw new Error("Failed to load product types");
      return res.json();
    },
  });

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/inventory/config", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "product_type", displayName, description }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to add product type (L0–L5 only)");
      return;
    }
    toast.success("Product type created");
    setDisplayName("");
    setDescription("");
    await queryClient.invalidateQueries({ queryKey: ["inv-product-types"] });
  };

  const handleDelete = async (id: string) => {
    const res = await fetch(`/api/v1/inventory/config?kind=product_type&id=${id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete (L0–L5 only)");
      return;
    }
    toast.success("Deleted");
    await queryClient.invalidateQueries({ queryKey: ["inv-product-types"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Layers className="h-5 w-5 text-[#2874f0]" />
          Product Type
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          L0–L5 CRUD for product categories; L6–L7 read-only.
        </p>
      </div>

      <form onSubmit={handleAdd} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
        <div className="md:col-span-4 space-y-1.5">
          <Label className="text-xs">Product Type Name</Label>
          <Input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="e.g. Solar Panels" required />
        </div>
        <div className="md:col-span-6 space-y-1.5">
          <Label className="text-xs">Description</Label>
          <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Category notes" />
        </div>
        <div className="md:col-span-2">
          <Button type="submit" className="w-full bg-[#1e2330] text-white gap-1">
            <Plus className="h-4 w-4" /> Add Type
          </Button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white divide-y">
        {isLoading ? (
          <p className="p-4 text-sm text-slate-500">Loading...</p>
        ) : (data?.data ?? []).length === 0 ? (
          <p className="p-4 text-sm text-slate-500">No product types created yet.</p>
        ) : (
          (data?.data ?? []).map((t) => (
            <div key={t._id} className="flex items-center justify-between p-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm text-slate-900">{t.displayName}</span>
                  <Badge variant="outline" className="text-[11px] font-mono">{t.slug}</Badge>
                </div>
                {t.description && <p className="text-xs text-slate-500 mt-0.5">{t.description}</p>}
              </div>
              <Button size="icon" variant="ghost" className="text-rose-600" onClick={() => handleDelete(t._id)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
