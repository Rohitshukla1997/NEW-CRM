import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth/session";
import { DashboardShell } from "@/components/dashboard-shell";

export const instant = false;

/**
 * Server layout: the session cookie is read once per request on the server,
 * so the sidebar, header and every page get the user in the first render
 * instead of each calling /api/v1/auth/me from the browser.
 *
 * With cacheComponents on, a request-time read must sit behind <Suspense>.
 */
export default function DashboardLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <AuthenticatedShell>{children}</AuthenticatedShell>
    </Suspense>
  );
}

async function AuthenticatedShell({ children }: { children: ReactNode }) {
  const user = await getSessionUser();
  if (!user) redirect("/");
  return <DashboardShell user={user}>{children}</DashboardShell>;
}

function DashboardLoading() {
  return (
    <div className="flex h-screen flex-col">
      <div className="h-16 shrink-0 border-b border-slate-800 bg-[#1e2330]" />
      <div className="flex-1 bg-slate-50/70 p-4 text-sm text-slate-500">
        Loading...
      </div>
    </div>
  );
}
