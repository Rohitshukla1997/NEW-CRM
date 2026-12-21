"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Building2, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { toCompanySlug, useActiveMargCompany } from "@/components/marg/active-company-bar";

type Company = {
  _id: string;
  companyCode: string;
  abbreviation?: string;
  companyLogo?: string;
  name: string;
  gstin: string;
  financialYear: string;
  state: string;
  address: string;
  phone: string;
  email: string;
};

export default function MargCompanyPage() {
  const [rows, setRows] = useState<Company[]>([]);
  const { setActiveCompanyId, reloadCompanies } = useActiveMargCompany();

  const load = useCallback(async () => {
    const res = await fetch("/api/v1/marg/companies");
    const json = await res.json();
    if (res.ok) setRows(json.data || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const remove = async (id: string) => {
    const res = await fetch(`/api/v1/marg/companies?id=${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(json.error || "Failed to delete company");
      return;
    }
    toast.success("Company deleted");
    load();
    reloadCompanies();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">1. Company Creation</h1>
          <p className="text-xs text-slate-500">
            Manage business companies, tax &amp; registration profiles, contacts, and bank accounts.
          </p>
        </div>
        <Link href="/dashboard/deals/company/new">
          <Button size="sm">
            <Plus className="mr-1.5 h-4 w-4" /> Add Company
          </Button>
        </Link>
      </div>

      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-slate-600">
            <tr>
              <th className="border-r border-slate-200 px-3 py-2.5">Code</th>
              <th className="border-r border-slate-200 px-3 py-2.5">Company Name</th>
              <th className="border-r border-slate-200 px-3 py-2.5">GSTIN</th>
              <th className="border-r border-slate-200 px-3 py-2.5">FY</th>
              <th className="border-r border-slate-200 px-3 py-2.5">State</th>
              <th className="border-r border-slate-200 px-3 py-2.5">Contact</th>
              <th className="w-[150px] whitespace-nowrap px-3 py-2.5 text-center">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-400">
                  No companies yet. Click Add Company to create one.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="hover:bg-slate-50">
                  <td className="border-r border-slate-200 px-3 py-2.5 font-mono">
                    {r.abbreviation || r.companyCode}
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-medium text-slate-900">
                    <div className="flex items-center gap-2">
                      {r.companyLogo ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={r.companyLogo}
                          alt={r.name}
                          className="h-5 w-5 shrink-0 rounded border border-slate-200 object-contain"
                        />
                      ) : (
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                      )}
                      <span>{r.name}</span>
                    </div>
                  </td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-mono">{r.gstin || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5">{r.financialYear}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 text-slate-500">{r.state || "—"}</td>
                  <td className="border-r border-slate-200 px-3 py-2.5 font-mono text-slate-500">
                    {r.phone || "—"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-center">
                    <div className="inline-flex items-center justify-center gap-1.5">
                      <Link href={`/company-workspace/${toCompanySlug(r.name) || r._id}`}>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-[11px] font-medium text-slate-800"
                          onClick={() => setActiveCompanyId(r._id)}
                        >
                          <Eye className="mr-1 h-3.5 w-3.5" /> View
                        </Button>
                      </Link>
                      <Link href={`/dashboard/deals/company/${r._id}/edit`}>
                        <Button variant="outline" size="sm" className="h-7 px-2">
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2 text-red-600 hover:text-red-700"
                        onClick={() => remove(r._id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
