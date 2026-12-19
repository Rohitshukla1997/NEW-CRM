"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Building2,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
  Upload,
  UserCog,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { DataTableColumnFilter } from "@/components/ui/data-table-column-filter";
import { exportRowsToPdf } from "@/lib/crm/export-utils";
import { exportRowsToExcel } from "@/lib/spreadsheet";
import {
  ExportColumnsDialog,
  type ExportFormat,
} from "@/components/ui/export-columns-dialog";
import { AdminImportDialog } from "./admin-import-dialog";
import type {
  AdminSetupFacets,
  AdminSetupFilters,
  AdminSetupListResult,
  AdminUserRow as AdminSetupRow,
} from "@/lib/admin-setup/list";
import {
  useInfiniteDepartments,
  useInfiniteDirectors,
  useInfiniteOrgUnits,
} from "@/hooks/use-admin-setup-options";
import { useSessionUser } from "@/components/providers/session-user-provider";

type AdminUserRow = AdminSetupRow;

const EXPORT_COLUMNS: {
  key: string;
  label: string;
  defaultChecked?: boolean;
  hint?: string;
  value: (r: AdminUserRow) => string;
}[] = [
  { key: "name", label: "Admin Profile", value: (r) => r.name },
  { key: "email", label: "Username", value: (r) => r.email },
  {
    key: "password",
    label: "Password",
    defaultChecked: false,
    hint: "Plain-text login passwords. Keep the file safe.",
    value: (r) => r.password ?? "Not stored",
  },
  {
    key: "role",
    label: "Role & Level",
    value: (r) => `L${r.hierarchyLevel} · ${r.roleCode} · ${r.roleTitle}`,
  },
  { key: "department", label: "Department", value: (r) => r.department },
  { key: "orgUnitName", label: "Org Structure", value: (r) => r.orgUnitName ?? "" },
  { key: "companyName", label: "Company", value: (r) => r.companyName ?? "" },
  { key: "directorName", label: "Director", value: (r) => r.directorName ?? "" },
  { key: "isActive", label: "Status", value: (r) => (r.isActive ? "Active" : "Suspended") },
  {
    key: "createdAt",
    label: "Created At",
    value: (r) =>
      r.createdAt
        ? new Date(r.createdAt).toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            year: "numeric",
          })
        : "",
  },
];

const CSUITE_ROLES = [
  { code: "COO", title: "Chief Operating Officer", dept: "OPERATIONS" },
  { code: "CTO", title: "Chief Technology Officer", dept: "ENGINEERING" },
  { code: "CFO", title: "Chief Financial Officer", dept: "FINANCE" },
  { code: "CSO", title: "Chief Sales Officer", dept: "SALES" },
  { code: "CMO", title: "Chief Marketing Officer", dept: "MARKETING" },
  { code: "CHRO", title: "Chief Human Resources Officer", dept: "HR_ADMIN" },
  { code: "CIO", title: "Chief Information Officer", dept: "ENGINEERING" },
  { code: "CISO", title: "Chief Information Security Officer", dept: "LEGAL_SECURITY" },
  { code: "CPO", title: "Chief Product Officer", dept: "ENGINEERING" },
  { code: "CLO", title: "Chief Legal Officer", dept: "LEGAL_SECURITY" },
  { code: "CCO", title: "Chief Compliance Officer", dept: "LEGAL_SECURITY" },
  { code: "CXO", title: "Chief Customer Officer", dept: "CUSTOMER_COMMERCE" },
];

/** "HR_ADMIN" -> "HR Admin", "IT ORGANIZATION" -> "IT Organization". */
function formatDepartment(code: string): string {
  if (!code) return "—";
  return code
    .trim()
    .split(/[_\s]+/)
    .map((part) =>
      part.length <= 2 ? part : part.charAt(0) + part.slice(1).toLowerCase()
    )
    .join(" ");
}

const DEPARTMENTS = [
  "GOVERNANCE",
  "EXECUTIVE",
  "SALES",
  "MARKETING",
  "ENGINEERING",
  "OPERATIONS",
  "FINANCE",
  "HR_ADMIN",
  "SUPPLY_CHAIN",
  "LEGAL_SECURITY",
  "CUSTOMER_COMMERCE",
];

/**
 * Client half of Admin Setup. The first page of rows arrives already rendered
 * from the server (initialData), so the browser only calls the API when the
 * user pages, sorts, searches, or after a create/edit/delete.
 */
export function AdminSetupClient({
  initialData,
}: {
  initialData: AdminSetupListResult;
}) {
  const queryClient = useQueryClient();
  const me = useSessionUser();


  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedDirectorId, setSelectedDirectorId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tier, setTier] = useState<"CEO" | "CSUITE" | "DEPARTMENT_HEAD">("CSUITE");
  const [roleCode, setRoleCode] = useState("COO");
  const [roleTitle, setRoleTitle] = useState("Chief Operating Officer");
  const [department, setDepartment] = useState("OPERATIONS");
  const [orgUnitId, setOrgUnitId] = useState("");
  const [companyId, setCompanyId] = useState("");

  // Edit modal state
  const [editingRow, setEditingRow] = useState<AdminUserRow | null>(null);
  const [editDirectorId, setEditDirectorId] = useState("");
  const [editDirectorLabel, setEditDirectorLabel] = useState("");
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editTier, setEditTier] = useState<"CEO" | "CSUITE" | "DEPARTMENT_HEAD">("CSUITE");
  const [editRoleCode, setEditRoleCode] = useState("COO");
  const [editRoleTitle, setEditRoleTitle] = useState("Chief Operating Officer");
  const [editDepartment, setEditDepartment] = useState("OPERATIONS");
  const [editOrgUnitId, setEditOrgUnitId] = useState("");
  const [editOrgUnitLabel, setEditOrgUnitLabel] = useState("");
  const [editCompanyId, setEditCompanyId] = useState("");
  const [editPassword, setEditPassword] = useState("");

  // Infinite scroll dropdown search & labels
  const [directorSearch, setDirectorSearch] = useState("");
  const [orgListSearch, setOrgListSearch] = useState("");
  const [orgUnitSearch, setOrgUnitSearch] = useState("");
  const [tierSearch, setTierSearch] = useState("");
  const [csuiteSearch, setCsuiteSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const [selectedDirectorLabel, setSelectedDirectorLabel] = useState("");
  const [selectedOrgName, setSelectedOrgName] = useState("");
  const [selectedOrgUnitLabel, setSelectedOrgUnitLabel] = useState("");
  const [editSelectedOrgName, setEditSelectedOrgName] = useState("");

  // Inline quick-create Department / Organization Unit dialog
  const [quickCreateType, setQuickCreateType] = useState<"DEPARTMENT" | "ORG_UNIT" | null>(null);
  const [quickTargetMode, setQuickTargetMode] = useState<"create" | "edit">("create");
  const [quickOrgName, setQuickOrgName] = useState("");
  const [quickName, setQuickName] = useState("");
  const [isSavingQuick, setIsSavingQuick] = useState(false);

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
    storageKey: "novacrm-admin-setup",
    initialPageSize: 10,
    initialTotal: initialData.meta.total,
  });

  // Excel-style per-column filters, applied on the server across all pages.
  const [columnFilters, setColumnFilters] = useState<AdminSetupFilters>({});
  const hasColumnFilters = Object.values(columnFilters).some((v) => v?.length);
  const setColumnFilter = (key: keyof AdminSetupFilters, values: string[]) => {
    setColumnFilters((prev) => ({ ...prev, [key]: values }));
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  };

  // The server rendered page 1 with default sort, no search and no filters;
  // reuse it for exactly that view so the first load makes no request.
  const isServerRenderedView =
    apiParams.page === initialData.meta.page &&
    apiParams.limit === initialData.meta.limit &&
    !apiParams.sort &&
    !apiParams.search &&
    !hasColumnFilters;

  const { data, isLoading, error } = useQuery({
    queryKey: ["admin-setup", apiParams, columnFilters],
    initialData: isServerRenderedView ? initialData : undefined,
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        sort: apiParams.sort ?? "hierarchyLevel",
        order: apiParams.order ?? "asc",
      });
      for (const [key, values] of Object.entries(columnFilters)) {
        for (const value of values ?? []) qs.append(key, value);
      }
      const res = await fetch(`/api/v1/admin/setup?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        throw new Error(err.reason ?? err.error ?? "Access denied");
      }
      const json = (await res.json()) as AdminSetupListResult;
      reportTotal(json.meta.total);
      return json;
    },
  });

  const orgUnits = data?.options?.orgUnits ?? [];
  // Keep showing the last known values while a filtered page loads.
  const facets: AdminSetupFacets = data?.facets ?? initialData.facets;
  const directors = data?.options?.directors ?? [];

  // Determine allowed tiers based on logged-in user's hierarchy level
  const actorLevel = me?.hierarchyLevel ?? 0;
  const isAnyModalOpen = isCreateOpen || Boolean(editingRow);

  const {
    data: dirPages,
    fetchNextPage: fetchNextDirectors,
    hasNextPage: hasNextDirectors,
    isFetchingNextPage: isFetchingNextDirectors,
    isLoading: isLoadingDirectors,
  } = useInfiniteDirectors(
    { search: directorSearch, limit: 10 },
    { enabled: isAnyModalOpen && actorLevel === 0 }
  );

  const activeTierForOrg = editingRow ? editTier : tier;
  const activeOrgName = editingRow
    ? editSelectedOrgName || (actorLevel === 3 ? me?.orgUnitName ?? "" : "")
    : selectedOrgName || (actorLevel === 3 ? me?.orgUnitName ?? "" : "");

  const {
    data: orgListPages,
    fetchNextPage: fetchNextOrgs,
    hasNextPage: hasNextOrgs,
    isFetchingNextPage: isFetchingNextOrgs,
    isLoading: isLoadingOrgs,
  } = useInfiniteOrgUnits(
    { search: orgListSearch, limit: 10, scope: "organization" },
    { enabled: isAnyModalOpen }
  );

  const {
    data: orgPages,
    fetchNextPage: fetchNextOrgUnits,
    hasNextPage: hasNextOrgUnits,
    isFetchingNextPage: isFetchingNextOrgUnits,
    isLoading: isLoadingOrgUnits,
  } = useInfiniteOrgUnits(
    {
      search: orgUnitSearch,
      limit: 10,
      scope: "department",
      organizationName: activeOrgName || undefined,
    },
    {
      enabled:
        isAnyModalOpen &&
        activeTierForOrg === "DEPARTMENT_HEAD" &&
        Boolean(activeOrgName),
    }
  );

  const {
    data: deptPages,
    fetchNextPage: fetchNextDepts,
    hasNextPage: hasNextDepts,
    isFetchingNextPage: isFetchingNextDepts,
    isLoading: isLoadingDepts,
  } = useInfiniteDepartments(
    { search: deptSearch, limit: 10 },
    { enabled: isAnyModalOpen }
  );

  const directorOptions = useMemo(
    () =>
      (dirPages?.pages ?? []).flatMap((p) =>
        p.data.map((d) => ({
          value: d._id,
          label: `${d.name} (${d.email})`,
        }))
      ),
    [dirPages]
  );

  const organizationOptions = useMemo(
    () =>
      (orgListPages?.pages ?? []).flatMap((p) =>
        p.data.map((u) => ({
          value: u._id,
          label: u.organizationName || u.name,
        }))
      ),
    [orgListPages]
  );

  const orgUnitOptions = useMemo(
    () =>
      (orgPages?.pages ?? []).flatMap((p) =>
        p.data.map((u) => ({
          value: u._id,
          label: u.name,
        }))
      ),
    [orgPages]
  );

  const csuiteOptions = useMemo(() => {
    const q = csuiteSearch.trim().toLowerCase();
    return CSUITE_ROLES.filter(
      (r) =>
        !q ||
        r.code.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q)
    ).map((r) => ({
      value: r.code,
      label: `${r.code} — ${r.title}`,
    }));
  }, [csuiteSearch]);

  const departmentOptions = useMemo(
    () =>
      (deptPages?.pages ?? []).flatMap((p) =>
        p.data.map((d) => ({
          value: d.code,
          label: d.name,
        }))
      ),
    [deptPages]
  );

  const openQuickCreate = (
    type: "DEPARTMENT" | "ORG_UNIT",
    mode: "create" | "edit",
    presetOrgName = ""
  ) => {
    setQuickCreateType(type);
    setQuickTargetMode(mode);
    setQuickOrgName(presetOrgName);
    setQuickName("");
  };

  const handleQuickCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickCreateType) return;
    setIsSavingQuick(true);
    try {
      const res = await fetch("/api/v1/org", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          organizationName: quickOrgName.trim(),
          name: quickName.trim(),
        }),
      });
      const payload = (await res.json()) as {
        data?: { _id: string; organizationName?: string; name: string };
        error?: string;
        reason?: string;
      };
      if (!res.ok) {
        toast.error(payload.reason ?? payload.error ?? "Failed to create");
        return;
      }

      const created = payload.data;
      if (created) {
        const createdOrg = created.organizationName || quickOrgName.trim();
        const isCsuiteTarget =
          quickTargetMode === "create"
            ? tier === "CSUITE"
            : editTier === "CSUITE";
        if (quickTargetMode === "create") {
          setSelectedOrgName(createdOrg);
          setOrgUnitId(created._id);
          setSelectedOrgUnitLabel(isCsuiteTarget ? createdOrg : created.name);
        } else {
          setEditSelectedOrgName(createdOrg);
          setEditOrgUnitId(created._id);
          setEditOrgUnitLabel(isCsuiteTarget ? createdOrg : created.name);
        }
      }

      toast.success(
        `Created ${quickCreateType === "DEPARTMENT" ? "Department" : "Organization Unit"}: ${quickName.trim()}`
      );
      setQuickCreateType(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-setup-departments"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-setup-org-units"] }),
        queryClient.invalidateQueries({ queryKey: ["admin-setup"] }),
        queryClient.invalidateQueries({ queryKey: ["org-units"] }),
      ]);
    } finally {
      setIsSavingQuick(false);
    }
  };

  const noopFetchNext = () => {};
  const allowedTiers = useMemo(() => {
    if (actorLevel <= 1) {
      return [
        { value: "CEO" as const, label: "CEO (Level 2)" },
        { value: "CSUITE" as const, label: "C-Suite Executive (Level 3)" },
        { value: "DEPARTMENT_HEAD" as const, label: "Department Head (Level 4)" },
      ];
    }
    if (actorLevel === 2) {
      return [
        { value: "CSUITE" as const, label: "C-Suite Executive (Level 3)" },
        { value: "DEPARTMENT_HEAD" as const, label: "Department Head (Level 4)" },
      ];
    }
    return [{ value: "DEPARTMENT_HEAD" as const, label: "Department Head (Level 4)" }];
  }, [actorLevel]);

  const tierOptions = useMemo(() => {
    const q = tierSearch.trim().toLowerCase();
    return allowedTiers.filter(
      (t) => !q || t.label.toLowerCase().includes(q) || t.value.toLowerCase().includes(q)
    );
  }, [allowedTiers, tierSearch]);

  // Default tier & orgUnit when user opens Create modal
  useEffect(() => {
    if (actorLevel === 3 && me) {
      setTier("DEPARTMENT_HEAD");
      setRoleCode("DEPT_HEAD");
      setRoleTitle(`${me.department} Head`);
      setDepartment(me.department);
    }
  }, [actorLevel, me]);

  const { data: companiesData } = useQuery({
    queryKey: ["companies"],
    queryFn: async () => {
      const res = await fetch("/api/v1/companies");
      if (!res.ok) return { data: [] };
      return (await res.json()) as {
        data: {
          _id: string;
          organizationName: string;
          name: string;
          code: string;
          primaryCeo: { _id: string; name: string } | null;
        }[];
      };
    },
  });
  const allCompanies = companiesData?.data ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (actorLevel === 0 && !selectedDirectorId) {
      toast.error("Please select a Director (L1) first");
      return;
    }
    const res = await fetch("/api/v1/admin/setup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        directorId: actorLevel === 0 ? selectedDirectorId : undefined,
        name,
        email,
        password,
        tier,
        roleCode: tier === "CEO" ? "CEO" : roleCode,
        roleTitle: tier === "CEO" ? "Chief Executive Officer" : roleTitle,
        department: tier === "CEO" ? "GOVERNANCE" : department,
        orgUnitId:
          orgUnitId ||
          (tier === "CEO" || tier === "CSUITE"
            ? organizationOptions[0]?.value
            : orgUnits[0]?._id) ||
          null,
        companyId: companyId || null,
      }),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create profile");
      return;
    }

    toast.success(`Created ${tier} profile for ${name}`);
    setIsCreateOpen(false);
    setSelectedDirectorId("");
    setSelectedDirectorLabel("");
    setSelectedOrgName("");
    setSelectedOrgUnitLabel("");
    setOrgUnitId("");
    setCompanyId("");
    setName("");
    setEmail("");
    setPassword("");
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-setup"] }),
      queryClient.invalidateQueries({ queryKey: ["companies"] }),
    ]);
  };

  const openEditModal = (row: AdminUserRow) => {
    setEditingRow(row);
    setEditDirectorId(row.directorId ?? "");
    setEditDirectorLabel(row.directorName ?? "");
    setEditName(row.name);
    setEditEmail(row.email);
    setEditTier(row.tier);
    setEditRoleCode(row.roleCode);
    setEditRoleTitle(row.roleTitle);
    setEditDepartment(row.department);
    setEditOrgUnitId(row.orgUnitId ?? "");
    setEditCompanyId(row.companyId ? String(row.companyId) : "");
    if (row.tier === "DEPARTMENT_HEAD" && row.orgUnitName?.includes(" — ")) {
      const [deptPart, orgPart] = row.orgUnitName.split(" — ");
      setEditSelectedOrgName(orgPart ?? "");
      setEditOrgUnitLabel(deptPart ?? "");
    } else {
      setEditSelectedOrgName(row.orgUnitName ?? "");
      setEditOrgUnitLabel(row.orgUnitName ?? "");
    }
    setEditPassword("");
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;
    if (actorLevel === 0 && !editDirectorId) {
      toast.error("Please select a Director (L1)");
      return;
    }

    const body: Record<string, unknown> = {
      id: editingRow._id,
      directorId: actorLevel === 0 ? editDirectorId : undefined,
      name: editName,
      email: editEmail,
      tier: editTier,
      roleCode: editTier === "CEO" ? "CEO" : editRoleCode,
      roleTitle: editTier === "CEO" ? "Chief Executive Officer" : editRoleTitle,
      department: editTier === "CEO" ? "GOVERNANCE" : editDepartment,
      orgUnitId:
        editOrgUnitId ||
        (editTier === "CEO" || editTier === "CSUITE"
          ? organizationOptions[0]?.value
          : null) ||
        null,
      companyId: editCompanyId || null,
    };
    if (editPassword.trim().length >= 6) {
      body.newPassword = editPassword.trim();
    }

    const res = await fetch("/api/v1/admin/setup", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to update profile");
      return;
    }

    toast.success(`Updated ${editName}`);
    setEditingRow(null);
    await queryClient.invalidateQueries({ queryKey: ["admin-setup"] });
  };

  const handleExport = async (keys: string[], format: ExportFormat) => {
    setExporting(true);
    try {
      const qs = new URLSearchParams({
        export: "1",
        ...(keys.includes("password") ? { includePasswords: "1" } : {}),
        search: apiParams.search,
        sort: apiParams.sort ?? "hierarchyLevel",
        order: apiParams.order ?? "asc",
      });
      for (const [key, values] of Object.entries(columnFilters)) {
        for (const value of values ?? []) qs.append(key, value);
      }
      const res = await fetch(`/api/v1/admin/setup?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        toast.error(err.reason ?? err.error ?? "Export failed");
        return;
      }
      const { data: all } = (await res.json()) as AdminSetupListResult;
      if (all.length === 0) {
        toast.error("No admin profiles to export");
        return;
      }
      const cols = EXPORT_COLUMNS.filter((c) => keys.includes(c.key));
      const headers = cols.map((c) => c.label);
      const rows = all.map((r) => cols.map((c) => c.value(r)));
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "excel") {
        await exportRowsToExcel(`admin-setup-${stamp}.xlsx`, "AdminProfiles", headers, rows);
      } else {
        exportRowsToPdf("Admin Setup Profiles", `admin-setup-${stamp}.pdf`, headers, rows);
      }
      setExportFormat(null);
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  const handleToggleStatus = async (row: AdminUserRow) => {
    const res = await fetch("/api/v1/admin/setup", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row._id, isActive: !row.isActive }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`${row.name} is now ${!row.isActive ? "Active" : "Suspended"}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-setup"] });
  };

  const handleDelete = async (row: AdminUserRow) => {
    const res = await fetch(`/api/v1/admin/setup?id=${row._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete profile");
      return;
    }
    toast.success(`Deleted ${row.name}`);
    await queryClient.invalidateQueries({ queryKey: ["admin-setup"] });
  };

  const columns = useMemo<ColumnDef<AdminUserRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Admin Profile"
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
            revealUrl={`/api/v1/admin/setup?revealId=${encodeURIComponent(row.original._id)}`}
            hasStoredPassword={row.original.hasStoredPassword}
          />
        ),
      },
      {
        accessorKey: "roleCode",
        header: ({ column }) => (
          <div className="flex items-center justify-center gap-1">
            <DataTableColumnHeader column={column} title="Role & Level" />
            <DataTableColumnFilter
              title="Role & Level"
              options={facets.role}
              selected={columnFilters.role ?? []}
              onChange={(v) => setColumnFilter("role", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700">
            L{row.original.hierarchyLevel} &middot; {row.original.roleCode} &middot;{" "}
            {row.original.roleTitle}
          </div>
        ),
      },
      {
        accessorKey: "department",
        header: ({ column }) => (
          <div className="flex items-center justify-center gap-1">
            <DataTableColumnHeader column={column} title="Department" />
            <DataTableColumnFilter
              title="Department"
              options={facets.department.map((o) => ({
                value: o.value,
                label: o.value === "GOVERNANCE" ? "Executive" : formatDepartment(o.value),
              }))}
              selected={columnFilters.department ?? []}
              onChange={(v) => setColumnFilter("department", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-800">
            {row.original.tier === "CEO"
              ? "Executive"
              : formatDepartment(row.original.department)}
          </div>
        ),
      },
      {
        id: "orgStructure",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700">
            Org Structure
            <DataTableColumnFilter
              title="Org Structure"
              options={facets.orgUnit}
              selected={columnFilters.orgUnit ?? []}
              onChange={(v) => setColumnFilter("orgUnit", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-xs">
            {row.original.orgUnitName ? (
              <p className="font-semibold text-slate-800 flex items-center justify-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span>{row.original.orgUnitName}</span>
              </p>
            ) : (
              <span className="text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        id: "company",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Company
            <DataTableColumnFilter
              title="Company"
              options={facets.company ?? []}
              selected={columnFilters.company ?? []}
              onChange={(v) => setColumnFilter("company", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-800 whitespace-nowrap">
            {row.original.companyName || (
              <span className="text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        id: "director",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700">
            Director
            <DataTableColumnFilter
              title="Director"
              options={facets.director}
              selected={columnFilters.director ?? []}
              onChange={(v) => setColumnFilter("director", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-800">
            {row.original.directorName || (
              <span className="text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "isActive",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700">
            Status
            <DataTableColumnFilter
              title="Status"
              options={facets.status}
              selected={columnFilters.status ?? []}
              onChange={(v) =>
                setColumnFilter("status", v as ("active" | "suspended")[])
              }
            />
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
          const item = row.original;
          return (
            <div className="flex items-center justify-center gap-1.5">
              <IconTooltip label="Edit profile">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => openEditModal(item)}
                  aria-label={`Edit ${item.name}`}
                  className="h-8 w-8"
                >
                  <Pencil className="h-3.5 w-3.5 text-slate-700" />
                </Button>
              </IconTooltip>
              <IconTooltip label={item.isActive ? "Suspend profile" : "Activate profile"}>
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleToggleStatus(item)}
                  aria-label={item.isActive ? `Suspend ${item.name}` : `Activate ${item.name}`}
                  className="h-8 w-8"
                >
                  <Power
                    className={
                      item.isActive
                        ? "h-3.5 w-3.5 text-amber-600"
                        : "h-3.5 w-3.5 text-emerald-600"
                    }
                  />
                </Button>
              </IconTooltip>
              <IconTooltip label="Delete profile">
                <Button
                  type="button"
                  size="icon"
                  variant="outline"
                  onClick={() => handleDelete(item)}
                  aria-label={`Delete ${item.name}`}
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
    [orgUnits, facets, columnFilters]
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
            <UserCog className="h-5 w-5 text-[#2874f0]" />
            Admin Setup (L2 / L3 / L4 Cascade)
          </h1>
          <p className="text-sm text-slate-500">
            Create &amp; manage CEO (L2), C-Suite (L3), and Department Head (L4)
            profiles linked to Org Structure.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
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

          <Dialog
            open={isCreateOpen}
            onOpenChange={(open) => {
              setIsCreateOpen(open);
              if (!open) setSelectedDirectorId("");
            }}
          >
            <DialogTrigger
              render={
                <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg self-start" />
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Create Admin Profile
            </DialogTrigger>

          <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-lg bg-white">
            <DialogHeader>
              <DialogTitle className="text-lg font-bold text-slate-900">
                Create L2 / L3 / L4 Admin Profile
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                {actorLevel === 0
                  ? "Step 1: Select a Director (L1), then create L2 / L3 / L4 credentials inside that Director's branch."
                  : "Select hierarchy tier and assign Department / Org Structure."}
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={handleCreate}
              autoComplete="off"
              className="space-y-3 pt-2"
            >
              {actorLevel === 0 && (
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <Label className="text-xs font-semibold text-slate-800">
                    Select Director (L1) *
                  </Label>
                  <InfiniteScrollSelect
                    value={selectedDirectorId}
                    onChange={(val, lbl) => {
                      setSelectedDirectorId(val);
                      if (lbl) setSelectedDirectorLabel(lbl);
                    }}
                    placeholder="Search & select a Director (L1)..."
                    onSearchChange={setDirectorSearch}
                    options={directorOptions}
                    isLoading={isLoadingDirectors}
                    hasNextPage={hasNextDirectors}
                    isFetchingNextPage={isFetchingNextDirectors}
                    fetchNextPage={fetchNextDirectors}
                    selectedLabel={selectedDirectorLabel}
                  />
                  {!selectedDirectorId && (
                    <p className="text-[11px] text-slate-500">
                      Select a Director first to unlock L2 (CEO), L3 (C-Suite),
                      and L4 (Department Head) creation inside their branch.
                    </p>
                  )}
                </div>
              )}

              {(actorLevel > 0 || selectedDirectorId) && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Full Name</Label>
                  <Input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rohan Verma"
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
                    placeholder="coo@company.com"
                    autoComplete="off"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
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
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Hierarchy Tier</Label>
                  <InfiniteScrollSelect
                    value={tier}
                    onChange={(v) => {
                      const next = v as "CEO" | "CSUITE" | "DEPARTMENT_HEAD";
                      setTier(next);
                      setOrgUnitId("");
                      setSelectedOrgUnitLabel("");
                      if (next === "CEO") {
                        setRoleCode("CEO");
                        setRoleTitle("Chief Executive Officer");
                        setDepartment("GOVERNANCE");
                      } else if (next === "CSUITE") {
                        setRoleCode("COO");
                        setRoleTitle("Chief Operating Officer");
                        setDepartment("OPERATIONS");
                      } else {
                        setRoleCode("DEPT_HEAD");
                        setRoleTitle("Department Head");
                        if (actorLevel === 3 && me) setDepartment(me.department);
                      }
                    }}
                    placeholder="Select Hierarchy Tier"
                    onSearchChange={setTierSearch}
                    options={tierOptions}
                    fetchNextPage={noopFetchNext}
                    selectedLabel={allowedTiers.find((t) => t.value === tier)?.label}
                  />
                </div>
              </div>

              {tier === "CSUITE" && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">C-Suite Role</Label>
                  <InfiniteScrollSelect
                    value={roleCode}
                    onChange={(v) => {
                      const found = CSUITE_ROLES.find((r) => r.code === v);
                      setRoleCode(v);
                      if (found) {
                        setRoleTitle(found.title);
                        setDepartment(found.dept);
                      }
                    }}
                    placeholder="Search C-Suite Role..."
                    onSearchChange={setCsuiteSearch}
                    options={csuiteOptions}
                    fetchNextPage={noopFetchNext}
                    selectedLabel={(() => {
                      const found = CSUITE_ROLES.find((r) => r.code === roleCode);
                      return found ? `${found.code} — ${found.title}` : roleCode;
                    })()}
                  />
                </div>
              )}

              {tier === "DEPARTMENT_HEAD" && (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">Role Title</Label>
                  <Input
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value)}
                    placeholder="e.g. Sales Director"
                    required
                  />
                </div>
              )}

              {(tier === "CEO" || tier === "CSUITE") && (() => {
                const activeOrgId = orgUnitId || organizationOptions[0]?.value || "";
                const fallbackLabel =
                  selectedOrgUnitLabel ||
                  organizationOptions.find((o) => o.value === activeOrgId)?.label ||
                  "";
                return (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">
                      Organization (Required — Full Org Access)
                    </Label>
                    <InfiniteScrollSelect
                      value={activeOrgId}
                      onChange={(val, lbl) => {
                        setOrgUnitId(val);
                        if (lbl) {
                          setSelectedOrgName(lbl);
                          setSelectedOrgUnitLabel(lbl);
                        }
                      }}
                      placeholder="Search & select Organization..."
                      onSearchChange={setOrgListSearch}
                      options={organizationOptions}
                      isLoading={isLoadingOrgs}
                      hasNextPage={hasNextOrgs}
                      isFetchingNextPage={isFetchingNextOrgs}
                      fetchNextPage={fetchNextOrgs}
                      selectedLabel={fallbackLabel}
                      onCreateNew={() => openQuickCreate("ORG_UNIT", "create")}
                      createNewLabel="Create Organization"
                      dropUp
                    />
                    {allCompanies.length > 0 && (
                      <div className="space-y-1 pt-2">
                        <Label className="text-xs font-semibold">
                          Company {tier === "CEO" ? "(Assign Primary CEO)" : "(Optional)"}
                        </Label>
                        <select
                          value={companyId}
                          onChange={(e) => setCompanyId(e.target.value)}
                          className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        >
                          <option value="">Organization-wide (No company)</option>
                          {allCompanies
                            .filter((c) => !selectedOrgName || c.organizationName === selectedOrgName)
                            .map((c) => {
                              const hasOtherCeo = tier === "CEO" && Boolean(c.primaryCeo);
                              return (
                                <option key={c._id} value={c._id} disabled={hasOtherCeo}>
                                  {c.name}
                                  {c.code ? ` (${c.code})` : ""}
                                  {hasOtherCeo ? ` — CEO: ${c.primaryCeo?.name}` : ""}
                                </option>
                              );
                            })}
                        </select>
                      </div>
                    )}
                  </div>
                );
              })()}

              {tier === "DEPARTMENT_HEAD" && (() => {
                const currentOrgName =
                  selectedOrgName || (actorLevel === 3 ? me?.orgUnitName ?? "" : "");
                const selectedOrgOptionValue =
                  organizationOptions.find((o) => o.label === currentOrgName)?.value || "";
                const orgCompanies = allCompanies.filter(
                  (c) => !currentOrgName || c.organizationName === currentOrgName
                );
                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          Organization (Required)
                        </Label>
                        <InfiniteScrollSelect
                          value={selectedOrgOptionValue}
                          disabled={actorLevel === 3 && Boolean(me?.orgUnitName)}
                          onChange={(_val, lbl) => {
                            if (lbl) setSelectedOrgName(lbl);
                            setCompanyId("");
                            setOrgUnitId("");
                            setSelectedOrgUnitLabel("");
                          }}
                          placeholder="Select Organization..."
                          onSearchChange={setOrgListSearch}
                          options={organizationOptions}
                          isLoading={isLoadingOrgs}
                          hasNextPage={hasNextOrgs}
                          isFetchingNextPage={isFetchingNextOrgs}
                          fetchNextPage={fetchNextOrgs}
                          selectedLabel={currentOrgName}
                          onCreateNew={
                            actorLevel === 3
                              ? undefined
                              : () => openQuickCreate("ORG_UNIT", "create")
                          }
                          createNewLabel="Create Organization"
                          dropUp
                        />
                      </div>

                      {orgCompanies.length > 0 && (
                        <div className="space-y-1">
                          <Label className="text-xs font-semibold">
                            Company (Optional)
                          </Label>
                          <select
                            value={companyId}
                            onChange={(e) => setCompanyId(e.target.value)}
                            className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                          >
                            <option value="">Organization-level (No company)</option>
                            {orgCompanies.map((c) => (
                              <option key={c._id} value={c._id}>
                                {c.name}
                                {c.code ? ` (${c.code})` : ""}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          Department (Required)
                        </Label>
                        <InfiniteScrollSelect
                          value={orgUnitId}
                          disabled={!currentOrgName}
                          onChange={(val, lbl) => {
                            setOrgUnitId(val);
                            if (lbl) setSelectedOrgUnitLabel(lbl);
                          }}
                          placeholder={
                            currentOrgName
                              ? "Select Department..."
                              : "Select Organization first"
                          }
                          onSearchChange={setOrgUnitSearch}
                        options={orgUnitOptions}
                        isLoading={isLoadingOrgUnits}
                        hasNextPage={hasNextOrgUnits}
                        isFetchingNextPage={isFetchingNextOrgUnits}
                        fetchNextPage={fetchNextOrgUnits}
                        selectedLabel={selectedOrgUnitLabel}
                        onCreateNew={
                          currentOrgName
                            ? () =>
                                openQuickCreate(
                                  "DEPARTMENT",
                                  "create",
                                  currentOrgName
                                )
                            : undefined
                        }
                        createNewLabel="Create Department"
                        dropUp
                      />
                      </div>
                    </div>
                  </div>
                );
              })()}
                </>
              )}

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
                  disabled={actorLevel === 0 && !selectedDirectorId}
                  className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                >
                  Create Profile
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
        searchPlaceholder="Search CEO, C-Suite, Dept Head, Org Unit..."
        isLoading={isLoading}
        ariaLabel="Admin setup table"
        storageKey="novacrm-admin-setup"
        allowAllRows
      />

      <ExportColumnsDialog
        format={exportFormat}
        onOpenChange={(open) => {
          if (!open) setExportFormat(null);
        }}
        columns={EXPORT_COLUMNS}
        storageKey="novacrm-admin-setup-export-columns"
        busy={exporting}
        onConfirm={handleExport}
      />

      <AdminImportDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        onImported={async () => {
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["admin-setup"] }),
            queryClient.invalidateQueries({ queryKey: ["companies"] }),
          ]);
        }}
      />

      {/* Edit Modal */}
      <Dialog
        open={Boolean(editingRow)}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Admin Profile
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update role, Department / Org Structure, or reset password.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleUpdate}
            autoComplete="off"
            className="space-y-3 pt-2"
          >
            {actorLevel === 0 && (
              <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                <Label className="text-xs font-semibold text-slate-800">
                  Director Branch (L1) *
                </Label>
                <InfiniteScrollSelect
                  value={editDirectorId}
                  onChange={(val, lbl) => {
                    setEditDirectorId(val);
                    if (lbl) setEditDirectorLabel(lbl);
                  }}
                  placeholder="Search & select a Director (L1)..."
                  onSearchChange={setDirectorSearch}
                  options={directorOptions}
                  isLoading={isLoadingDirectors}
                  hasNextPage={hasNextDirectors}
                  isFetchingNextPage={isFetchingNextDirectors}
                  fetchNextPage={fetchNextDirectors}
                  selectedLabel={editDirectorLabel}
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Full Name</Label>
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
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Hierarchy Tier</Label>
                <InfiniteScrollSelect
                  value={editTier}
                  onChange={(v) => {
                    setEditTier(v as "CEO" | "CSUITE" | "DEPARTMENT_HEAD");
                    setEditOrgUnitId("");
                    setEditOrgUnitLabel("");
                  }}
                  placeholder="Select Hierarchy Tier"
                  onSearchChange={setTierSearch}
                  options={tierOptions}
                  fetchNextPage={noopFetchNext}
                  selectedLabel={allowedTiers.find((t) => t.value === editTier)?.label}
                />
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
            </div>

            {editTier === "CSUITE" && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">C-Suite Role</Label>
                <InfiniteScrollSelect
                  value={editRoleCode}
                  onChange={(v) => {
                    const found = CSUITE_ROLES.find((r) => r.code === v);
                    setEditRoleCode(v);
                    if (found) {
                      setEditRoleTitle(found.title);
                      setEditDepartment(found.dept);
                    }
                  }}
                  placeholder="Search C-Suite Role..."
                  onSearchChange={setCsuiteSearch}
                  options={csuiteOptions}
                  fetchNextPage={noopFetchNext}
                  selectedLabel={(() => {
                    const found = CSUITE_ROLES.find((r) => r.code === editRoleCode);
                    return found ? `${found.code} — ${found.title}` : editRoleCode;
                  })()}
                />
              </div>
            )}

            {editTier === "DEPARTMENT_HEAD" && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Role Title</Label>
                <Input
                  value={editRoleTitle}
                  onChange={(e) => setEditRoleTitle(e.target.value)}
                  required
                />
              </div>
            )}

            {(editTier === "CEO" || editTier === "CSUITE") && (() => {
              const activeEditOrgId = editOrgUnitId || organizationOptions[0]?.value || "";
              const fallbackEditLabel =
                editOrgUnitLabel ||
                organizationOptions.find((o) => o.value === activeEditOrgId)?.label ||
                "";
              return (
                <div className="space-y-1">
                  <Label className="text-xs font-semibold">
                    Organization (Required — Full Org Access)
                  </Label>
                  <InfiniteScrollSelect
                    value={activeEditOrgId}
                    onChange={(val, lbl) => {
                      setEditOrgUnitId(val);
                      if (lbl) {
                        setEditSelectedOrgName(lbl);
                        setEditOrgUnitLabel(lbl);
                      }
                    }}
                    placeholder="Search & select Organization..."
                    onSearchChange={setOrgListSearch}
                    options={organizationOptions}
                    isLoading={isLoadingOrgs}
                    hasNextPage={hasNextOrgs}
                    isFetchingNextPage={isFetchingNextOrgs}
                    fetchNextPage={fetchNextOrgs}
                    selectedLabel={fallbackEditLabel}
                    onCreateNew={() => openQuickCreate("ORG_UNIT", "edit")}
                    createNewLabel="Create Organization"
                    dropUp
                  />
                  {allCompanies.length > 0 && (
                    <div className="space-y-1 pt-2">
                      <Label className="text-xs font-semibold">
                        Company {editTier === "CEO" ? "(Assign Primary CEO)" : "(Optional)"}
                      </Label>
                      <select
                        value={editCompanyId}
                        onChange={(e) => setEditCompanyId(e.target.value)}
                        className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                      >
                        <option value="">Organization-wide (No company)</option>
                        {allCompanies
                          .filter(
                            (c) =>
                              !editSelectedOrgName ||
                              c.organizationName === editSelectedOrgName
                          )
                          .map((c) => {
                            const hasOtherCeo =
                              editTier === "CEO" &&
                              Boolean(c.primaryCeo) &&
                              c.primaryCeo?._id !== editingRow?._id;
                            return (
                              <option key={c._id} value={c._id} disabled={hasOtherCeo}>
                                {c.name}
                                {c.code ? ` (${c.code})` : ""}
                                {hasOtherCeo ? ` — CEO: ${c.primaryCeo?.name}` : ""}
                              </option>
                            );
                          })}
                      </select>
                    </div>
                  )}
                </div>
              );
            })()}

            {editTier === "DEPARTMENT_HEAD" && (() => {
              const currentEditOrgName =
                editSelectedOrgName || (actorLevel === 3 ? me?.orgUnitName ?? "" : "");
              const selectedEditOrgOptionValue =
                organizationOptions.find((o) => o.label === currentEditOrgName)?.value || "";
              const editOrgCompanies = allCompanies.filter(
                (c) => !currentEditOrgName || c.organizationName === currentEditOrgName
              );
              return (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">
                        Organization (Required)
                      </Label>
                      <InfiniteScrollSelect
                        value={selectedEditOrgOptionValue}
                        disabled={actorLevel === 3 && Boolean(me?.orgUnitName)}
                        onChange={(_val, lbl) => {
                          if (lbl) setEditSelectedOrgName(lbl);
                          setEditCompanyId("");
                          setEditOrgUnitId("");
                          setEditOrgUnitLabel("");
                        }}
                        placeholder="Select Organization..."
                        onSearchChange={setOrgListSearch}
                        options={organizationOptions}
                        isLoading={isLoadingOrgs}
                        hasNextPage={hasNextOrgs}
                        isFetchingNextPage={isFetchingNextOrgs}
                        fetchNextPage={fetchNextOrgs}
                        selectedLabel={currentEditOrgName}
                        onCreateNew={
                          actorLevel === 3
                            ? undefined
                            : () => openQuickCreate("ORG_UNIT", "edit")
                        }
                        createNewLabel="Create Organization"
                        dropUp
                      />
                    </div>

                    {editOrgCompanies.length > 0 && (
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          Company (Optional)
                        </Label>
                        <select
                          value={editCompanyId}
                          onChange={(e) => setEditCompanyId(e.target.value)}
                          className="flex h-9 w-full rounded-md border border-slate-200 bg-white px-3 py-1 text-sm text-slate-900 shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                        >
                          <option value="">Organization-level (No company)</option>
                          {editOrgCompanies.map((c) => (
                            <option key={c._id} value={c._id}>
                              {c.name}
                              {c.code ? ` (${c.code})` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <div className="space-y-1">
                    <Label className="text-xs font-semibold">
                      Department (Required)
                    </Label>
                    <InfiniteScrollSelect
                      value={editOrgUnitId}
                      disabled={!currentEditOrgName}
                      onChange={(val, lbl) => {
                        setEditOrgUnitId(val);
                        if (lbl) setEditOrgUnitLabel(lbl);
                      }}
                      placeholder={
                        currentEditOrgName
                          ? "Select Department..."
                          : "Select Organization first"
                      }
                      onSearchChange={setOrgUnitSearch}
                      options={orgUnitOptions}
                      isLoading={isLoadingOrgUnits}
                      hasNextPage={hasNextOrgUnits}
                      isFetchingNextPage={isFetchingNextOrgUnits}
                      fetchNextPage={fetchNextOrgUnits}
                      selectedLabel={editOrgUnitLabel}
                      onCreateNew={
                        currentEditOrgName
                          ? () =>
                              openQuickCreate(
                                "DEPARTMENT",
                                "edit",
                                currentEditOrgName
                              )
                          : undefined
                      }
                      createNewLabel="Create Department"
                      dropUp
                    />
                    </div>
                  </div>
                </div>
              );
            })()}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingRow(null)}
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

      {/* Quick Create Department / Organization Unit Modal */}
      <Dialog
        open={Boolean(quickCreateType)}
        onOpenChange={(open) => {
          if (!open) setQuickCreateType(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-md bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              {quickCreateType === "DEPARTMENT"
                ? "Create Department"
                : "Create Organization Unit"}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {quickCreateType === "DEPARTMENT"
                ? "Add a new Department and select it immediately."
                : "Add a new Organization Unit and select it immediately."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleQuickCreateSubmit} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Organization Name</Label>
              <Input
                value={quickOrgName}
                onChange={(e) => setQuickOrgName(e.target.value)}
                placeholder="e.g. NovaCorp Global"
                disabled={quickCreateType === "DEPARTMENT"}
                className={
                  quickCreateType === "DEPARTMENT"
                    ? "bg-slate-100 text-slate-600 cursor-not-allowed"
                    : ""
                }
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Department Name</Label>
              <Input
                value={quickName}
                onChange={(e) => setQuickName(e.target.value)}
                placeholder="e.g. Sales & Marketing"
                required
              />
            </div>
            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setQuickCreateType(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isSavingQuick}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {isSavingQuick ? "Saving..." : "Create & Select"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
