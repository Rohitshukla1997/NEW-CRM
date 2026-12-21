import { Suspense } from "react";
import { ShieldAlert } from "lucide-react";
import { DataTablePageSkeleton } from "@/components/ui/data-table-page-skeleton";
import { guardServerRender } from "@/lib/auth/policy";
import { listDirectors, listOrganizationNames } from "@/lib/superadmin/directors";
import { DirectorsClient } from "./directors-client";

/**
 * Server-rendered: authorizes, audits and loads the first page of directors
 * during the request, so the table arrives filled in the HTML.
 */
export default function SuperAdminDirectorsPage() {
  // Own boundary so client navigation within the dashboard shows the
  // skeleton instantly while the session check and query stream in.
  return (
    <Suspense fallback={<DataTablePageSkeleton />}>
      <DirectorsContent />
    </Suspense>
  );
}

async function DirectorsContent() {
  const guard = await guardServerRender({
    resourceType: "DirectorCredential",
    action: "list",
  });

  const isSuperAdmin =
    guard.ok &&
    (guard.user.roleCode === "SUPERADMIN" || guard.user.tier === "SUPERADMIN");

  if (!guard.ok || !isSuperAdmin) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 flex items-center gap-3 text-sm text-red-700">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <span>
          {guard.ok
            ? "Only SuperAdmin can access Director provisioning"
            : guard.reason}
        </span>
      </div>
    );
  }

  const [initialData, organizations] = await Promise.all([
    listDirectors({ tenantId: guard.user.tenantId }),
    listOrganizationNames(guard.user.tenantId),
  ]);
  return <DirectorsClient initialData={initialData} organizations={organizations} />;
}
