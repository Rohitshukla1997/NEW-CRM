"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Plus, TrendingDown } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Asset = { _id: string; assetCode: string; name: string; category: string; location: string; custodian: string; purchaseCost: number; currentValue: number; depreciationMethod: string; usefulLifeYears: number; nextMaintenanceDate: string; status: string };

export default function ErpAssetsPage() {
  const [assets, setAssets] = useState<Asset[]>([]);
  const [form, setForm] = useState({ name: "", category: "IT & Electronics", location: "HQ Floor 2", custodian: "Operations", purchaseCost: 85000, depreciationMethod: "SLM", usefulLifeYears: 5, nextMaintenanceDate: "2027-01-15" });

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/erp/assets");
    const json = await res.json();
    if (res.ok) setAssets(json.assets || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const createAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/erp/assets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(form),
    });
    if (res.ok) {
      toast.success("Fixed Asset capitalized");
      setForm({ name: "", category: "IT & Electronics", location: "HQ Floor 2", custodian: "Operations", purchaseCost: 85000, depreciationMethod: "SLM", usefulLifeYears: 5, nextMaintenanceDate: "2027-01-15" });
      load();
    }
  };

  const runDepreciation = async (id: string) => {
    const res = await fetch("/api/v1/erp/assets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, action: "DEPRECIATE" }),
    });
    if (res.ok) {
      toast.success("Annual depreciation entry posted");
      load();
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Fixed Assets & Depreciation</h1>
        <p className="text-xs text-slate-500">
          Fixed asset register, capitalization, SLM/WDV depreciation schedules, custodian transfers, and preventive maintenance.
        </p>
      </div>

      <form onSubmit={createAsset} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs">
        <Input required placeholder="Asset Name *" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <Input placeholder="Location" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
        <Input placeholder="Custodian" value={form.custodian} onChange={(e) => setForm({ ...form, custodian: e.target.value })} />
        <Input type="number" placeholder="Purchase Cost ₹" value={form.purchaseCost} onChange={(e) => setForm({ ...form, purchaseCost: Number(e.target.value) })} />
        <select value={form.depreciationMethod} onChange={(e) => setForm({ ...form, depreciationMethod: e.target.value })} className="h-9 border rounded px-2 bg-white">
          <option value="SLM">SLM (Straight Line)</option>
          <option value="WDV">WDV (Written Down)</option>
        </select>
        <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Capitalize</Button>
      </form>

      <div className="bg-white border border-slate-200 rounded-lg p-4 overflow-x-auto">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b text-left text-slate-500">
              <th className="py-2 pr-2">Code</th>
              <th className="py-2 pr-2">Asset</th>
              <th className="py-2 pr-2">Location / Custodian</th>
              <th className="py-2 pr-2">Purchase Cost</th>
              <th className="py-2 pr-2">Current Value</th>
              <th className="py-2 pr-2">Method</th>
              <th className="py-2">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {assets.map((a) => (
              <tr key={a._id}>
                <td className="py-2 pr-2 font-mono">{a.assetCode}</td>
                <td className="py-2 pr-2 font-medium text-slate-900">{a.name}</td>
                <td className="py-2 pr-2 text-slate-500"><Building2 className="h-3 w-3 inline mr-1" />{a.location} · {a.custodian}</td>
                <td className="py-2 pr-2">₹{a.purchaseCost.toLocaleString()}</td>
                <td className="py-2 pr-2 font-semibold">₹{a.currentValue.toLocaleString()}</td>
                <td className="py-2 pr-2">{a.depreciationMethod} ({a.usefulLifeYears}y)</td>
                <td className="py-2">
                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => runDepreciation(a._id)}>
                    <TrendingDown className="h-3 w-3 mr-1" /> Depreciate
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
