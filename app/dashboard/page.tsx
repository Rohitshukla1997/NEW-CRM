"use client";

import { Suspense, useEffect, useState } from "react";
import { ExecutiveDashboard } from "@/components/crm/executive-dashboard";
import { LeadsWorkspace } from "@/components/crm/leads-workspace";
import type { SessionUser } from "@/types/auth.types";

export default function DashboardPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [tab, setTab] = useState<"executive" | "crm">("executive");

  useEffect(() => {
    fetch("/api/v1/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((json: { user?: SessionUser } | null) => {
        if (json?.user) {
          setUser(json.user);
          if (json.user.hierarchyLevel >= 6) {
            setTab("crm");
          }
        }
      })
      .catch(() => {});
  }, []);

  const isExecutive = !user || user.hierarchyLevel <= 3;

  return (
    <Suspense
      fallback={
        <div className="p-4 text-sm text-slate-500">Loading dashboard...</div>
      }
    >
      <div className="space-y-4">
        {isExecutive && (
          <div className="bg-slate-100 p-1 rounded-lg inline-flex gap-1">
            <button
              type="button"
              onClick={() => setTab("executive")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === "executive"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              Executive Command Center
            </button>
            <button
              type="button"
              onClick={() => setTab("crm")}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                tab === "crm"
                  ? "bg-white text-slate-900 shadow-2xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              CRM Pipeline
            </button>
          </div>
        )}

        {tab === "executive" && isExecutive ? (
          <ExecutiveDashboard />
        ) : (
          <LeadsWorkspace />
        )}
      </div>
    </Suspense>
  );
}
