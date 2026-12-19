"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Crown,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
  Upload,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { PasswordRevealCell } from "@/components/ui/password-reveal-cell";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";
import { exportRowsToPdf } from "@/lib/crm/export-utils";
import { exportRowsToExcel } from "@/lib/spreadsheet";
import {
  ExportColumnsDialog,
  type ExportFormat,
} from "@/components/ui/export-columns-dialog";
import { DirectorImportDialog } from "./director-import-dialog";
import type {
  DirectorListResult,
  DirectorRow,
} from "@/lib/superadmin/directors";

type DirectorProfile = DirectorRow;
type DirectorsResponse = DirectorListResult;

/** Columns offered in the export dialog, in output order. */
const EXPORT_COLUMNS: {
  key: string;
  label: string;
  defaultChecked?: boolean;
  hint?: string;
  value: (d: DirectorProfile) => string;
}[] = [
  { key: "name", label: "Director", value: (d) => d.name },
  { key: "email", label: "Username", value: (d) => d.email },
  {
    key: "password",
    label: "Password",
    defaultChecked: false,
    hint: "Plain-text login passwords. Keep the file safe.",
    value: (d) => d.password ?? "Not stored",
  },
  { key: "roleTitle", label: "Role", value: (d) => d.roleTitle },
  {
    key: "organizationName",
    label: "Organization",
    value: (d) => d.organizationName || "Unassigned",
  },
  { key: "hierarchyLevel", label: "Level", value: (d) => `L${d.hierarchyLevel}` },
  { key: "isActive", label: "Status", value: (d) => (d.isActive ? "Active" : "Suspended") },
  {
    key: "createdAt",
    label: "Created At",
    value: (d) =>
      d.createdAt
        ? new Date(d.createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "",
  },
];

/**
 * Client half of the Directors page. The first page of rows arrives already
 * rendered from the server (initialData), so the browser only calls the API
 * when the user pages, sorts, searches, or after a create/edit/delete.
 */
export function DirectorsClient({
  initialData,
  organizations,
}: {
  initialData: DirectorsResponse;
  organizations: string[];
}) {
  const queryClient = useQueryClient();

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleTitle, setRoleTitle] = useState("Managing Director");
  const [organizationName, setOrganizationName] = useState("");

  // Edit modal state
  const [editingDirector, setEditingDirector] = useState<DirectorProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRoleTitle, setEditRoleTitle] = useState("Managing Director");
  const [editOrganizationName, setEditOrganizationName] = useState("");
  const [editPassword, setEditPassword] = useState("");

  const [isImportOpen, setIsImportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null);
  const [exporting, setExporting] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
    reportTotal,
  } = useDataTable({
    storageKey: "novacrm-superadmin-directors",
    initialPageSize: 10,
    initialTotal: initialData.meta.total,
  });

  // The server rendered page 1 with default sort and no search; reuse it for
  // exactly that view so the first load makes no request.
  const isServerRenderedView =
    apiParams.page === initialData.meta.page &&
    apiParams.limit === initialData.meta.limit &&
    !apiParams.sort &&
    !apiParams.search;

  const { data, isLoading, error } = useQuery({
    queryKey: ["superadmin-directors", apiParams],
    initialData: isServerRenderedView ? initialData : undefined,
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        sort: apiParams.sort ?? "createdAt",
        order: apiParams.order ?? "desc",
      });
      const res = await fetch(`/api/v1/superadmin/executives?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        throw new Error(err.reason ?? err.error ?? "Access denied");
      }
      const json = (await res.json()) as DirectorsResponse;
      reportTotal(json.meta.total);
      return json;
    },
  });

  /**
   * Exports every director matching the current search and sort (not just
   * the visible page). Passwords are fetched only when that column is picked.
   */
  const handleExport = async (keys: string[], format: ExportFormat) => {
    setExporting(true);
    try {
      const qs = new URLSearchParams({
        export: "1",
        ...(keys.includes("password") ? { includePasswords: "1" } : {}),
        search: apiParams.search,
        sort: apiParams.sort ?? "createdAt",
        order: apiParams.order ?? "desc",
      });
      const res = await fetch(`/api/v1/superadmin/executives?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        toast.error(err.reason ?? err.error ?? "Export failed");
        return;
      }
      const { data: all } = (await res.json()) as DirectorsResponse;
      if (all.length === 0) {
        toast.error("No directors to export");
        return;
      }
      const cols = EXPORT_COLUMNS.filter((c) => keys.includes(c.key));
      const headers = cols.map((c) => c.label);
      const rows = all.map((d) => cols.map((c) => c.value(d)));
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "excel") {
        await exportRowsToExcel(`directors-${stamp}.xlsx`, "Directors", headers, rows);
      } else {
        exportRowsToPdf("Directors", `directors-${stamp}.pdf`, headers, rows);
      }
      setExportFormat(null);
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleCreateDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/superadmin/executives", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        roleTitle,
        organizationName,
      }),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create director");
      return;
    }

    toast.success(`Created Director profile for ${name}`);
    setIsCreateOpen(false);
    setName("");
    setEmail("");
    setPassword("");
    setRoleTitle("Managing Director");
    setOrganizationName("");
    await queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] });
  };

  const openEditModal = (director: DirectorProfile) => {
    setEditingDirector(director);
    setEditName(director.name);
    setEditEmail(director.email);
    setEditRoleTitle(director.roleTitle);
    setEditOrganizationName(director.organizationName ?? "");
    setEditPassword("");
  };

  const handleUpdateDirector = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDirector) return;

    const body: Record<string, unknown> = {
      id: editingDirector._id,
      name: editName,
      email: editEmail,
      roleTitle: editRoleTitle,
      organizationName: editOrganizationName,
    };
    if (editPassword.trim().length >= 6) {
      body.newPassword = editPassword.trim();
    }

    const res = await fetch("/api/v1/superadmin/executives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to update director");
      return;
    }

    toast.success(`Updated ${editName}`);
    setEditingDirector(null);
    await queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] });
  };

  const handleToggleStatus = async (director: DirectorProfile) => {
    const res = await fetch("/api/v1/superadmin/executives", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: director._id,
        isActive: !director.isActive,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(
      `${director.name} is now ${!director.isActive ? "Active" : "Suspended"}`
    );
    await queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] });
  };

  const handleDelete = async (director: DirectorProfile) => {
    const res = await fetch(`/api/v1/superadmin/executives?id=${director._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete director");
      return;
    }
    toast.success(`Deleted ${director.name}`);
    await queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] });
  };

  const columns = useMemo<ColumnDef<DirectorProfile>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Director"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm font-semibold text-slate-900">
            {row.original.name}
          </div>
        ),
      },
      {
        accessorKey: "email",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Username"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-700">
            {row.original.email}
          </div>
        ),
      },
      {
        id: "password",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700">
            Password
          </div>
        ),
        cell: ({ row }) => (
          <PasswordRevealCell
            // Remount after a password reset so no stale reveal lingers.
            key={`${row.original._id}-${String(row.original.hasStoredPassword)}`}
            revealUrl={`/api/v1/superadmin/executives?revealId=${encodeURIComponent(row.original._id)}`}
            hasStoredPassword={row.original.hasStoredPassword}
          />
        ),
      },
      {
        accessorKey: "roleCode",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Role"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700">
            {row.original.roleTitle}
          </div>
        ),
      },
      {
        accessorKey: "orgUnitName",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Organization"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700">
            {row.original.organizationName || (
              <span className="text-slate-400">Unassigned</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "hierarchyLevel",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Level"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center">
            <span className="font-mono text-xs text-slate-600">
              L{row.original.hierarchyLevel}
            </span>
          </div>
        ),
      },
      {
        accessorKey: "isActive",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700">
            Status
          </div>
        ),
        cell: ({ row }) => (
          <div
            className={`text-center text-sm font-medium ${
              row.original.isActive ? "text-emerald-700" : "text-red-700"
            }`}
          >
            {row.original.isActive ? "Active" : "Suspended"}
          </div>
        ),
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Created At"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-500">
            {row.original.createdAt
              ? new Date(row.original.createdAt).toLocaleDateString("en-US", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })
              : "—"}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700">
            Actions
          </div>
        ),
        cell: ({ row }) => {
          const director = row.original;
          return (
            <div className="flex items-center justify-center gap-1.5">
              <IconTooltip label="Edit director">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => openEditModal(director)}
                  aria-label={`Edit ${director.name}`}
                  className="h-8 w-8"
                >
                  <Pencil className="h-3.5 w-3.5 text-slate-700" />
                </Button>
              </IconTooltip>
              <IconTooltip
                label={director.isActive ? "Suspend director" : "Activate director"}
              >
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleToggleStatus(director)}
                  aria-label={
                    director.isActive
                      ? `Suspend ${director.name}`
                      : `Activate ${director.name}`
                  }
                  className="h-8 w-8"
                >
                  <Power
                    className={
                      director.isActive
                        ? "h-3.5 w-3.5 text-amber-600"
                        : "h-3.5 w-3.5 text-emerald-600"
                    }
                  />
                </Button>
              </IconTooltip>
              <IconTooltip label="Delete director">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleDelete(director)}
                  aria-label={`Delete ${director.name}`}
                  className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </IconTooltip>
            </div>
          );
        },
      },
    ],
    []
  );

  if (error) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-6 flex items-center gap-3 text-sm text-red-700">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <span>{(error as Error).message}</span>
      </div>
    );
  }

  const meta = data?.meta;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Crown className="h-5 w-5 text-amber-500" />
            Director Credential Provisioning
          </h1>
          <p className="text-sm text-slate-500">
            SuperAdmin-only CRUD to create and manage Managing Director (L1)
            login profiles.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {meta && (
            <Badge variant="outline" className="font-mono text-xs bg-white">
              Directors: {meta.directorCount}
            </Badge>
          )}

          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 bg-white text-xs"
            onClick={() => setIsImportOpen(true)}
          >
            <Upload className="h-4 w-4" />
            Bulk Import
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 bg-white text-xs"
            onClick={() => setExportFormat("excel")}
            disabled={exporting}
          >
            <FileSpreadsheet className="h-4 w-4" />
            Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-9 gap-1.5 bg-white text-xs"
            onClick={() => setExportFormat("pdf")}
            disabled={exporting}
          >
            <FileText className="h-4 w-4" />
            PDF
          </Button>

          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger
              render={
                <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg" />
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Create Director
            </DialogTrigger>

            <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900">
                  Create Director Login Profile
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Provision a root Managing Director (Level 1) credential.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleCreateDirector}
                autoComplete="off"
                className="space-y-3 pt-2"
              >
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Director Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rajesh Verma"
                    autoComplete="off"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Login Email</Label>
                  <Input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="director@company.com"
                    autoComplete="off"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Role</Label>
                  <Input
                    value="DIRECTOR — Managing Director (Level 1)"
                    disabled
                    readOnly
                    className="bg-slate-100 text-slate-600 cursor-not-allowed"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Organization</Label>
                  <select
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                  >
                    <option value="">Unassigned</option>
                    {organizations.map((org) => (
                      <option key={org} value={org}>
                        {org}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Password</Label>
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Min 6 characters"
                    autoComplete="new-password"
                    minLength={6}
                    required
                  />
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setIsCreateOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                  >
                    Create Director
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {/* Server-Side Paginated DataTable */}
      <DataTable
        columns={columns}
        data={data?.data ?? []}
        totalCount={meta?.total ?? 0}
        pageCount={meta?.totalPages ?? 1}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search Director..."
        isLoading={isLoading}
        ariaLabel="Director provisioning table"
        bordered
        storageKey="novacrm-superadmin-directors"
        allowAllRows
      />

      <ExportColumnsDialog
        format={exportFormat}
        onOpenChange={(open) => {
          if (!open) setExportFormat(null);
        }}
        columns={EXPORT_COLUMNS}
        storageKey="novacrm-superadmin-directors-export-columns"
        busy={exporting}
        onConfirm={handleExport}
      />

      <DirectorImportDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        onImported={() =>
          queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] })
        }
      />

      {/* Edit Modal */}
      <Dialog
        open={Boolean(editingDirector)}
        onOpenChange={(open) => {
          if (!open) setEditingDirector(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Director Profile
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update details or leave password blank to keep current password.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleUpdateDirector}
            autoComplete="off"
            className="space-y-3 pt-2"
          >
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Director Name</Label>
              <Input
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Login Email</Label>
              <Input
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Role</Label>
              <Input
                value="DIRECTOR — Managing Director (Level 1)"
                disabled
                readOnly
                className="bg-slate-100 text-slate-600 cursor-not-allowed"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Organization</Label>
              <select
                value={editOrganizationName}
                onChange={(e) => setEditOrganizationName(e.target.value)}
                className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
              >
                <option value="">Unassigned</option>
                {editOrganizationName &&
                  !organizations.includes(editOrganizationName) && (
                    <option value={editOrganizationName}>
                      {editOrganizationName}
                    </option>
                  )}
                {organizations.map((org) => (
                  <option key={org} value={org}>
                    {org}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">
                New Password (Optional)
              </Label>
              <PasswordInput
                value={editPassword}
                onChange={(e) => setEditPassword(e.target.value)}
                placeholder="Leave blank to keep existing"
                autoComplete="new-password"
                minLength={6}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingDirector(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                Save Changes
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
