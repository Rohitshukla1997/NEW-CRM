"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  ArrowLeft,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  BookText,
  Building2,
  FileSpreadsheet,
  Landmark,
  LayoutDashboard,
  Package,
  Receipt,
  ReceiptText,
  RotateCcw,
  ShoppingBag,
  Users,
  Wallet,
} from "lucide-react";
import { fetchMargCompaniesShared, matchMargCompany } from "@/components/marg/active-company-bar";
import { useSessionKeepAlive } from "@/components/providers/session-user-provider";

type CompanyInfo = {
  _id: string;
  companyCode: string;
  abbreviation?: string;
  name: string;
  gstin: string;
  financialYear: string;
  state: string;
};

export function CompanyWorkspaceShell({ children }: { children: React.ReactNode }) {
  useSessionKeepAlive();
  const params = useParams<{ companyId: string }>();
  const pathname = usePathname();
  const companyId = params?.companyId || "";
  const [company, setCompany] = useState<CompanyInfo | null>(null);

  useEffect(() => {
    if (!companyId) return;
    let cancelled = false;
    fetchMargCompaniesShared()
      .then((list) => {
        if (cancelled) return;
        const found = matchMargCompany<CompanyInfo>(list as unknown as CompanyInfo[], companyId) || null;
        setCompany(found);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [companyId]);

  const base = `/company-workspace/${companyId}`;
  const navItems = [
    { title: "Company Dashboard", href: base, icon: LayoutDashboard },
    { title: "Sales Bill", href: `${base}/sales-bill`, icon: Receipt },
    { title: "Purchase Bill", href: `${base}/purchase-bill`, icon: ShoppingBag },
    { title: "Item Master (Inventory)", href: `${base}/item-master`, icon: Package },
    { title: "Receipt (Received)", href: `${base}/receipt`, icon: Wallet },
    { title: "Payment (Debit)", href: `${base}/payment`, icon: Wallet },
    { title: "Cash & Bank", href: `${base}/cash-bank`, icon: Landmark },
    { title: "Ledger Creation", href: `${base}/ledger-creation`, icon: Users },
    { title: "Ledger Account Listing", href: `${base}/ledger-listing`, icon: BookOpen },
    { title: "Sales Book", href: `${base}/sales-book`, icon: BookText },
    { title: "Purchase & Sales Return", href: `${base}/returns`, icon: RotateCcw },
    { title: "Contra (Cash ↔ Bank)", href: `${base}/contra`, icon: ArrowLeftRight },
    { title: "Proforma / Quotation", href: `${base}/proforma`, icon: FileSpreadsheet },
    { title: "Daily Expense", href: `${base}/daily-expense`, icon: ReceiptText },
    { title: "Financial & GST Reports", href: `${base}/reports`, icon: BarChart3 },
  ];

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50">
      <aside className="w-64 shrink-0 bg-[#1e2330] text-white flex flex-col border-r border-[#2a3142]">
        <div className="p-4 border-b border-[#2a3142] space-y-2.5">
          <Link
            href="/dashboard/deals/company"
            className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Main CRM
          </Link>
          <div className="flex items-start gap-2.5 pt-1">
            <div className="h-9 w-9 rounded-lg bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Building2 className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white truncate">
                {company?.name || "Loading Company..."}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                {company ? `${company.abbreviation || company.companyCode} · FY ${company.financialYear}` : "Marg ERP Workspace"}
              </div>
              {company?.gstin && (
                <div className="text-[10px] font-mono text-slate-400 truncate">
                  GSTIN: {company.gstin}
                </div>
              )}
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto p-2.5 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-300 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.title}</span>
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-14 shrink-0 bg-[#1e2330] text-white px-6 flex items-center justify-between border-b border-[#2a3142]">
          <div className="text-xs text-slate-300">
            <span className="font-semibold text-white">{company?.name || "Company Workspace"}</span>
            <span className="mx-2 text-slate-500">/</span>
            <span>{navItems.find((n) => n.href === pathname)?.title || "Dashboard"}</span>
          </div>
          {company?.state && (
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-white/10 text-slate-200">
              {company.state}
            </span>
          )}
        </header>
        <main className="flex-1 overflow-y-auto p-6">{children}</main>
      </div>
    </div>
  );
}
