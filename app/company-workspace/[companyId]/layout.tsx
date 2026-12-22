import React, { Suspense } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { CompanyWorkspaceShell } from "@/components/marg/company-workspace-shell";

export default function CompanyWorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<div className="p-8 text-xs text-slate-500">Loading company workspace...</div>}>
      <AuthenticatedWorkspace>{children}</AuthenticatedWorkspace>
    </Suspense>
  );
}

// Same gate as the dashboard layout: without a valid session, go to login
// instead of rendering a workspace whose API calls all fail with 401.
async function AuthenticatedWorkspace({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/");
  return <CompanyWorkspaceShell>{children}</CompanyWorkspaceShell>;
}
