import React, { Suspense } from "react";
import { CompanyWorkspaceShell } from "@/components/marg/company-workspace-shell";

export default function CompanyWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading company workspace...</div>}>
      <CompanyWorkspaceShell>{children}</CompanyWorkspaceShell>
    </Suspense>
  );
}
