import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { DataTablePageSkeleton } from "@/components/ui/data-table-page-skeleton";
import { guardServerRender } from "@/lib/auth/policy";
import { listAdminProfiles } from "@/lib/admin-setup/list";
import { AdminSetupClient } from "./admin-setup-client";

/**
 * Server-rendered: authorizes, audits and loads the first page of admin
 * profiles during the request, so the table arrives filled in the HTML.
 */
export default function AdminSetupPage() {
  // Own boundary so client navigation within the dashboard shows the
  // skeleton instantly while the session check and query stream in.
  return (
    <Suspense fallback={<DataTablePageSkeleton />}>
      <AdminSetupContent />
    </Suspense>
  );
}

async function AdminSetupContent() {
  const guard = await guardServerRender({
    resourceType: "AdminSetup",
    action: "list",
  });

  const reason = !guard.ok
    ? guard.reason
    : guard.user.hierarchyLevel > 3
      ? "Only SuperAdmin, Director, CEO, or C-Suite can access Admin Setup"
      : null;

  if (!guard.ok || reason) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 flex items-center gap-3 text-sm text-red-700">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <span>{reason}</span>
      </div>
    );
  }

  const initialData = await listAdminProfiles({ actor: guard.user });
  return <AdminSetupClient initialData={initialData} />;
}
