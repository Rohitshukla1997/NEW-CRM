"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Building2 } from "lucide-react";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";

export type MargCompanyOption = {
  _id: string;
  companyCode: string;
  name: string;
  gstin: string;
  financialYear: string;
  isDefault?: boolean;
};

export function toCompanySlug(name: string): string {
  return (name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function matchMargCompany<T extends { _id: string; companyCode?: string; name: string }>(
  list: T[],
  param: string
): T | undefined {
  const decoded = decodeURIComponent(param || "").trim();
  const lower = decoded.toLowerCase();
  return list.find(
    (c) =>
      c._id === decoded ||
      (c.companyCode && c.companyCode.toLowerCase() === lower) ||
      toCompanySlug(c.name) === lower ||
      c.name.toLowerCase() === lower
  );
}

const STORAGE_KEY = "marg_active_company_id";

export function setStoredMargCompanyId(id: string) {
  if (typeof window !== "undefined") {
    localStorage.setItem(STORAGE_KEY, id);
    window.dispatchEvent(new CustomEvent("marg-company-changed", { detail: id }));
  }
}

export function useActiveMargCompany() {
  const params = useParams<{ companyId?: string }>();
  const routeCompanyId = params?.companyId ? String(params.companyId) : "";
  const isHexId = /^[0-9a-fA-F]{24}$/.test(routeCompanyId);
  const [companies, setCompanies] = useState<MargCompanyOption[]>([]);
  const [activeCompanyId, setActiveCompanyIdState] = useState<string>(isHexId ? routeCompanyId : "");
  const [loading, setLoading] = useState(true);

  const loadCompanies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/v1/marg/companies");
      const json = await res.json();
      const list: MargCompanyOption[] = res.ok ? json.data || [] : [];
      setCompanies(list);

      if (routeCompanyId) {
        const matched = matchMargCompany(list, routeCompanyId);
        const resolvedId = matched?._id || (isHexId ? routeCompanyId : "");
        setActiveCompanyIdState(resolvedId);
        if (resolvedId && typeof window !== "undefined") localStorage.setItem(STORAGE_KEY, resolvedId);
        return;
      }

      const saved = typeof window !== "undefined" ? localStorage.getItem(STORAGE_KEY) : null;
      const validSaved = list.find((c) => c._id === saved);
      if (validSaved) {
        setActiveCompanyIdState(validSaved._id);
      } else if (list.length > 0) {
        const def = list.find((c) => c.isDefault) || list[0];
        setActiveCompanyIdState(def._id);
        if (typeof window !== "undefined") localStorage.setItem(STORAGE_KEY, def._id);
      } else {
        setActiveCompanyIdState("");
      }
    } finally {
      setLoading(false);
    }
  }, [routeCompanyId]);

  useEffect(() => {
    loadCompanies();
    const handler = (e: Event) => {
      const id = (e as CustomEvent<string>).detail;
      if (id) setActiveCompanyIdState(id);
    };
    window.addEventListener("marg-company-changed", handler);
    return () => window.removeEventListener("marg-company-changed", handler);
  }, [loadCompanies]);

  const setActiveCompanyId = (id: string) => {
    setActiveCompanyIdState(id);
    setStoredMargCompanyId(id);
  };

  const activeCompany = companies.find((c) => c._id === activeCompanyId) || null;

  return { companies, activeCompanyId, activeCompany, setActiveCompanyId, loading, reloadCompanies: loadCompanies };
}

export function ActiveCompanyBar({
  companies,
  activeCompanyId,
  onChange,
}: {
  companies: MargCompanyOption[];
  activeCompanyId: string;
  onChange: (id: string) => void;
}) {
  const params = useParams<{ companyId?: string }>();
  const [search, setSearch] = useState("");
  const noopFetchNext = useCallback(() => {}, []);
  if (params?.companyId) return null;
  const active = companies.find((c) => c._id === activeCompanyId);

  return (
    <div className="bg-slate-900 text-white rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2.5">
        <Building2 className="h-4 w-4 text-emerald-400 shrink-0" />
        <div>
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Active Company</div>
          {active ? (
            <div className="font-semibold text-white">
              {active.name} <span className="text-slate-400 font-normal">({active.companyCode} · FY {active.financialYear})</span>
            </div>
          ) : (
            <div className="text-amber-300">
              No company selected —{" "}
              <Link href="/dashboard/deals/company" className="underline font-semibold">
                Create a Company first
              </Link>
            </div>
          )}
        </div>
      </div>

      {companies.length > 0 && (
        <div className="w-64 text-slate-900">
          <InfiniteScrollSelect
            value={activeCompanyId}
            onChange={(v) => {
              if (v) onChange(v);
            }}
            placeholder="Switch Company"
            onSearchChange={setSearch}
            fetchNextPage={noopFetchNext}
            options={companies
              .filter(
                (c) =>
                  !search ||
                  c.name.toLowerCase().includes(search.toLowerCase()) ||
                  c.companyCode.toLowerCase().includes(search.toLowerCase())
              )
              .map((c) => ({
                value: c._id,
                label: `${c.name} (${c.companyCode})`,
              }))}
            selectedLabel={active ? `${active.name} (${active.companyCode})` : undefined}
          />
        </div>
      )}
    </div>
  );
}
