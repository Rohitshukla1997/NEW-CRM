"use client";

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ChevronDown,
  ChevronRight,
  GitFork,
  List,
  Pencil,
  Plus,
  Power,
  FileSpreadsheet,
  FileText,
  ShieldAlert,
  Trash2,
  Upload,
  UsersRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRevealCell } from "@/components/ui/password-reveal-cell";
import { IconTooltip } from "@/components/ui/icon-tooltip";
import { Label } from "@/components/ui/label";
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
import { DataTableColumnFilter } from "@/components/ui/data-table-column-filter";
import { exportRowsToPdf } from "@/lib/crm/export-utils";
import { exportRowsToExcel } from "@/lib/spreadsheet";
import {
  ExportColumnsDialog,
  type ExportFormat,
} from "@/components/ui/export-columns-dialog";
import { MemberImportDialog } from "./member-import-dialog";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { useSessionUser } from "@/components/providers/session-user-provider";

type MemberTier = "MANAGER" | "TEAM_LEAD" | "STAFF";

interface MemberRow {
  _id: string;
  employeeId?: string;
  name: string;
  email: string;
  mobile?: string;
  roleCode: string;
  roleTitle: string;
  tier: MemberTier;
  hierarchyLevel: number;
  department: string;
  orgUnitName?: string;
  companyName?: string;
  teamName?: string;
  reportingTo?: string;
  reportingToName?: string;
  reportingToTier?: string;
  isActive: boolean;
  hasStoredPassword?: boolean;
  password?: string | null;
  createdAt: string;
}

const EXPORT_COLUMNS: {
  key: string;
  label: string;
  defaultChecked?: boolean;
  hint?: string;
  value: (r: MemberRow) => string;
}[] = [
  { key: "name", label: "Name", value: (r) => r.name },
  { key: "employeeId", label: "Employee ID", value: (r) => r.employeeId ?? "" },
  { key: "email", label: "Email", value: (r) => r.email },
  {
    key: "password",
    label: "Password",
    defaultChecked: false,
    hint: "Plain-text login passwords. Keep the file safe.",
    value: (r) => r.password ?? "Not stored",
  },
  { key: "mobile", label: "Mobile", value: (r) => r.mobile ?? "" },
  { key: "roleTitle", label: "Role", value: (r) => r.roleTitle },
  { key: "tier", label: "Tier", value: (r) => r.tier },
  { key: "hierarchyLevel", label: "Level", value: (r) => `L${r.hierarchyLevel}` },
  { key: "reportingToName", label: "Reporting To", value: (r) => r.reportingToName ?? "" },
  { key: "orgUnitName", label: "Org Unit", value: (r) => r.orgUnitName ?? "" },
  { key: "companyName", label: "Company", value: (r) => r.companyName ?? "" },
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

interface ReportingManagerOption {
  _id: string;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  roleTitle: string;
  department?: string;
  orgUnitName: string;
}

interface HierarchyTreeNode {
  _id: string;
  name: string;
  email: string;
  employeeId?: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  orgUnitName?: string;
  teamName?: string;
  isActive: boolean;
  children: HierarchyTreeNode[];
}

function TreeNodeCard({
  node,
  depth = 0,
}: {
  node: HierarchyTreeNode;
  depth?: number;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = node.children.length > 0;

  const levelBadgeColor =
    node.hierarchyLevel === 4
      ? "bg-purple-50 text-purple-700 border-purple-200"
      : node.hierarchyLevel === 5
        ? "bg-blue-50 text-blue-700 border-blue-200"
        : node.hierarchyLevel === 6
          ? "bg-amber-50 text-amber-700 border-amber-200"
          : "bg-slate-50 text-slate-700 border-slate-200";

  return (
    <div className={depth > 0 ? "ml-6 pl-4 border-l-2 border-slate-200" : ""}>
      <div className="my-2 bg-white border border-slate-200/90 rounded-xl p-3 shadow-2xs flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {hasChildren ? (
            <button
              type="button"
              onClick={() => setExpanded((p) => !p)}
              className="h-6 w-6 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-500 shrink-0"
              aria-label={expanded ? "Collapse" : "Expand"}
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4" />
              ) : (
                <ChevronRight className="h-4 w-4" />
              )}
            </button>
          ) : (
            <span className="w-6 shrink-0" />
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-slate-900">
                {node.name}
              </span>
              <Badge
                variant="outline"
                className={`text-[10px] font-semibold ${levelBadgeColor}`}
              >
                L{node.hierarchyLevel} · {node.tier}
              </Badge>
              {node.employeeId && (
                <span className="font-mono text-[11px] text-slate-400">
                  {node.employeeId}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {node.roleTitle}
              {node.teamName ? ` · Team: ${node.teamName}` : ""}
              {node.orgUnitName ? ` · ${node.orgUnitName}` : ""}
            </p>
          </div>
        </div>

        <Badge
          variant="outline"
          className={
            node.isActive
              ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-[10px]"
              : "border-rose-200 bg-rose-50 text-rose-700 text-[10px]"
          }
        >
          {node.isActive ? "ACTIVE" : "SUSPENDED"}
        </Badge>
      </div>

      {hasChildren && expanded && (
        <div>
          {node.children.map((child) => (
            <TreeNodeCard key={child._id} node={child} depth={depth + 1} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function MemberManagementPage() {
  const queryClient = useQueryClient();
  const me = useSessionUser();
  const [activeTab, setActiveTab] = useState<"table" | "tree">("table");
  const [tierFilter, setTierFilter] = useState<"ALL" | "TEAM_LEAD" | "STAFF">("ALL");


  const actorLevel = me?.hierarchyLevel ?? 0;
  const canProvision = actorLevel <= 5;

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [tier, setTier] = useState<"" | MemberTier>("");
  const [roleTitle, setRoleTitle] = useState("Team Lead");
  const [teamName, setTeamName] = useState("");
  const [reportingTo, setReportingTo] = useState("");
  const [reportingToLabel, setReportingToLabel] = useState("");

  // Edit modal state
  const [editingRow, setEditingRow] = useState<MemberRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editTier, setEditTier] = useState<MemberTier>("TEAM_LEAD");
  const [editRoleTitle, setEditRoleTitle] = useState("");
  const [editTeamName, setEditTeamName] = useState("");
  const [editReportingTo, setEditReportingTo] = useState("");
  const [editReportingToLabel, setEditReportingToLabel] = useState("");
  const [editPassword, setEditPassword] = useState("");

  // Search filters for InfiniteScrollSelect
  const [tierSearch, setTierSearch] = useState("");
  const [mgrSearch, setMgrSearch] = useState("");
  const noopFetchNext = () => {};

  useEffect(() => {
    if (actorLevel === 5) {
      setTier("TEAM_LEAD");
      setRoleTitle("Team Lead");
    }
  }, [actorLevel]);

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
    storageKey: "novacrm-members",
    initialPageSize: 10,
  });

  const [columnFilters, setColumnFilters] = useState<Record<string, string[]>>({});
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [exportFormat, setExportFormat] = useState<ExportFormat | null>(null);
  const [exporting, setExporting] = useState(false);

  const setColumnFilter = (key: string, values: string[]) => {
    setColumnFilters((prev) => ({ ...prev, [key]: values }));
    setPagination((prev) => (prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }));
  };

  const { data, isLoading, error } = useQuery({
    queryKey: ["members", apiParams, tierFilter, columnFilters],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        sort: apiParams.sort ?? "hierarchyLevel",
        order: apiParams.order ?? "asc",
      });
      if (tierFilter === "ALL") {
        qs.set("tiers", "TEAM_LEAD,STAFF");
      } else {
        qs.set("tier", tierFilter);
      }
      for (const [key, values] of Object.entries(columnFilters)) {
        for (const value of values ?? []) qs.append(key, value);
      }
      const res = await fetch(`/api/v1/members?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        throw new Error(err.reason ?? err.error ?? "Access denied");
      }
      const json = (await res.json()) as {
        data: MemberRow[];
        meta: { page: number; limit: number; total: number; totalPages: number };
        facets?: Record<string, { value: string; label: string }[]>;
        tree: HierarchyTreeNode[];
        options: { reportingManagers: ReportingManagerOption[] };
      };
      reportTotal(json.meta.total);
      return json;
    },
  });

  const allowedTiers = useMemo(() => {
    return [
      { value: "TEAM_LEAD" as const, label: "Team Lead (Level 6)" },
      { value: "STAFF" as const, label: "Staff (Level 7)" },
    ];
  }, []);

  const tierOptions = useMemo(() => {
    const q = tierSearch.trim().toLowerCase();
    return allowedTiers.filter(
      (t) => !q || t.label.toLowerCase().includes(q)
    );
  }, [allowedTiers, tierSearch]);

  const reportingManagers = data?.options?.reportingManagers ?? [];

  const getManagersForSelectedTier = (selectedTier: "" | MemberTier) => {
    if (!selectedTier) return [];
    const requiredMgrLevel = selectedTier === "TEAM_LEAD" ? 5 : 6;
    const q = mgrSearch.trim().toLowerCase();
    return reportingManagers
      .filter((m) => m.hierarchyLevel === requiredMgrLevel)
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.roleTitle.toLowerCase().includes(q) ||
          m.tier.toLowerCase().includes(q) ||
          m.orgUnitName.toLowerCase().includes(q) ||
          (m.department ?? "").toLowerCase().includes(q)
      )
      .map((m) => {
        const orgOrDept = m.orgUnitName || m.department || "";
        return {
          value: m._id,
          label: `${m.name} (L${m.hierarchyLevel} · ${m.roleTitle}${orgOrDept ? ` · ${orgOrDept}` : ""})`,
        };
      });
  };

  const createManagerOptions = useMemo(
    () => getManagersForSelectedTier(tier),
    [reportingManagers, tier, mgrSearch]
  );

  const editManagerOptions = useMemo(
    () => getManagersForSelectedTier(editTier),
    [reportingManagers, editTier, mgrSearch]
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tier || !reportingTo) {
      toast.error("Please select Hierarchy Tier and Reporting Manager first");
      return;
    }
    const res = await fetch("/api/v1/members", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        employeeId: employeeId.trim() || undefined,
        name: name.trim(),
        email: email.trim(),
        mobile: mobile.trim(),
        password,
        tier,
        roleTitle: roleTitle.trim(),
        teamName: teamName.trim(),
        reportingTo: reportingTo || undefined,
      }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create member");
      return;
    }

    toast.success(`Created ${tier} credential for ${name.trim()}`);
    setIsCreateOpen(false);
    setTier("");
    setEmployeeId("");
    setName("");
    setEmail("");
    setMobile("");
    setPassword("");
    setTeamName("");
    setReportingTo("");
    setReportingToLabel("");
    await queryClient.invalidateQueries({ queryKey: ["members"] });
  };

  const openEditModal = (row: MemberRow) => {
    setEditingRow(row);
    setEditName(row.name);
    setEditEmail(row.email);
    setEditMobile(row.mobile ?? "");
    setEditTier(row.tier);
    setEditRoleTitle(row.roleTitle);
    setEditTeamName(row.teamName ?? "");
    setEditReportingTo(row.reportingTo ?? "");
    setEditReportingToLabel(
      row.reportingToName
        ? `${row.reportingToName} (${row.reportingToTier})`
        : ""
    );
    setEditPassword("");
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRow) return;

    const body: Record<string, unknown> = {
      id: editingRow._id,
      name: editName.trim(),
      email: editEmail.trim(),
      mobile: editMobile.trim(),
      tier: editTier,
      roleTitle: editRoleTitle.trim(),
      teamName: editTeamName.trim(),
      reportingTo: editReportingTo || undefined,
    };
    if (editPassword.trim().length >= 6) {
      body.newPassword = editPassword.trim();
    }

    const res = await fetch("/api/v1/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Update failed");
      return;
    }

    toast.success(`Updated ${editName.trim()}`);
    setEditingRow(null);
    await queryClient.invalidateQueries({ queryKey: ["members"] });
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
      if (tierFilter === "ALL") {
        qs.set("tiers", "TEAM_LEAD,STAFF");
      } else {
        qs.set("tier", tierFilter);
      }
      for (const [key, values] of Object.entries(columnFilters)) {
        for (const value of values ?? []) qs.append(key, value);
      }
      const res = await fetch(`/api/v1/members?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        toast.error(err.reason ?? err.error ?? "Export failed");
        return;
      }
      const { data: all } = (await res.json()) as { data: MemberRow[] };
      if (all.length === 0) {
        toast.error("No members to export");
        return;
      }
      const cols = EXPORT_COLUMNS.filter((c) => keys.includes(c.key));
      const headers = cols.map((c) => c.label);
      const rows = all.map((r) => cols.map((c) => c.value(r)));
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === "excel") {
        await exportRowsToExcel(`members-${stamp}.xlsx`, "Members", headers, rows);
      } else {
        exportRowsToPdf("Team Members (L6 / L7)", `members-${stamp}.pdf`, headers, rows);
      }
      setExportFormat(null);
    } catch {
      toast.error("Export failed");
    } finally {
      setExporting(false);
    }
  };

  const toggleStatus = async (row: MemberRow) => {
    const res = await fetch("/api/v1/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row._id, isActive: !row.isActive }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(
      `${row.name} is now ${!row.isActive ? "Active" : "Suspended"}`
    );
    await queryClient.invalidateQueries({ queryKey: ["members"] });
  };

  const deleteMember = async (row: MemberRow) => {
    const res = await fetch(`/api/v1/members?id=${row._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete member");
      return;
    }
    toast.success(`Deleted ${row.name}`);
    await queryClient.invalidateQueries({ queryKey: ["members"] });
  };

  const columns = useMemo<ColumnDef<MemberRow>[]>(
    () => [
      {
        accessorKey: "name",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Name"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm font-semibold text-slate-900 whitespace-nowrap">
            {row.original.name}
          </div>
        ),
      },
      {
        accessorKey: "employeeId",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Employee ID
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-600 whitespace-nowrap">
            {row.original.employeeId || <span className="text-slate-400">—</span>}
          </div>
        ),
      },
      {
        accessorKey: "email",
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Email"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-700 whitespace-nowrap">
            {row.original.email}
          </div>
        ),
      },
      {
        id: "password",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Password
          </div>
        ),
        cell: ({ row }) => (
          <PasswordRevealCell
            key={`${row.original._id}-${String(Boolean(row.original.hasStoredPassword))}`}
            revealUrl={`/api/v1/members?revealId=${encodeURIComponent(row.original._id)}`}
            hasStoredPassword={Boolean(row.original.hasStoredPassword)}
          />
        ),
      },
      {
        accessorKey: "mobile",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Mobile
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-600 whitespace-nowrap">
            {row.original.mobile || <span className="text-slate-400">—</span>}
          </div>
        ),
      },
      {
        accessorKey: "roleTitle",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Role
            <DataTableColumnFilter
              title="Role"
              options={data?.facets?.role ?? []}
              selected={columnFilters.role ?? []}
              onChange={(v) => setColumnFilter("role", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700 whitespace-nowrap">
            {row.original.roleTitle}
          </div>
        ),
      },
      {
        accessorKey: "tier",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Tier
            <DataTableColumnFilter
              title="Tier"
              options={data?.facets?.tierCol ?? []}
              selected={columnFilters.tierCol ?? []}
              onChange={(v) => setColumnFilter("tierCol", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-600 whitespace-nowrap">
            {row.original.tier}
          </div>
        ),
      },
      {
        accessorKey: "hierarchyLevel",
        header: ({ column }) => (
          <div className="flex items-center justify-center gap-1">
            <DataTableColumnHeader column={column} title="Level" />
            <DataTableColumnFilter
              title="Level"
              options={data?.facets?.level ?? []}
              selected={columnFilters.level ?? []}
              onChange={(v) => setColumnFilter("level", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center font-mono text-xs text-slate-600 whitespace-nowrap">
            L{row.original.hierarchyLevel}
          </div>
        ),
      },
      {
        accessorKey: "reportingToName",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Reporting To
            <DataTableColumnFilter
              title="Reporting To"
              options={data?.facets?.reportingTo ?? []}
              selected={columnFilters.reportingTo ?? []}
              onChange={(v) => setColumnFilter("reportingTo", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-800 whitespace-nowrap">
            {row.original.reportingToName || (
              <span className="text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "orgUnitName",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Org Unit
            <DataTableColumnFilter
              title="Org Unit"
              options={data?.facets?.orgUnit ?? []}
              selected={columnFilters.orgUnit ?? []}
              onChange={(v) => setColumnFilter("orgUnit", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700 whitespace-nowrap">
            {row.original.orgUnitName || (
              <span className="text-slate-400">—</span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "companyName",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700 whitespace-nowrap">
            Company
            <DataTableColumnFilter
              title="Company"
              options={data?.facets?.company ?? []}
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
        accessorKey: "isActive",
        header: () => (
          <div className="flex items-center justify-center gap-1 text-xs font-semibold text-slate-700">
            Status
            <DataTableColumnFilter
              title="Status"
              options={data?.facets?.status ?? []}
              selected={columnFilters.status ?? []}
              onChange={(v) => setColumnFilter("status", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div className="flex justify-center">
            <Badge
              variant="outline"
              className={
                row.original.isActive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 text-[11px]"
                  : "border-rose-200 bg-rose-50 text-rose-700 text-[11px]"
              }
            >
              {row.original.isActive ? "ACTIVE" : "SUSPENDED"}
            </Badge>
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
          <div className="text-center text-xs text-slate-600 whitespace-nowrap">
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
        cell: ({ row }) =>
          canProvision ? (
            <div className="flex items-center justify-center gap-1.5">
              <IconTooltip label="Edit member">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => openEditModal(row.original)}
                  aria-label="Edit member"
                >
                  <Pencil className="h-3.5 w-3.5 text-slate-700" />
                </Button>
              </IconTooltip>
              <IconTooltip
                label={row.original.isActive ? "Suspend member" : "Activate member"}
              >
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => toggleStatus(row.original)}
                  aria-label={row.original.isActive ? "Suspend member" : "Activate member"}
                >
                  <Power
                    className={
                      row.original.isActive
                        ? "h-3.5 w-3.5 text-amber-600"
                        : "h-3.5 w-3.5 text-emerald-600"
                    }
                  />
                </Button>
              </IconTooltip>
              <IconTooltip label="Delete member">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 text-red-600 hover:bg-red-50"
                  onClick={() => deleteMember(row.original)}
                  aria-label="Delete member"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </IconTooltip>
            </div>
          ) : (
            <div className="text-center text-[11px] text-slate-400">
              View Only
            </div>
          ),
      },
    ],
    [canProvision, data?.facets, columnFilters, setPagination]
  );

  if (error) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 flex items-center gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold text-sm">Member Management Restricted</p>
          <p className="text-xs mt-0.5">{(error as Error).message}</p>
        </div>
      </div>
    );
  }

  const meta = data?.meta;
  const tree = data?.tree ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <UsersRound className="h-5 w-5 text-[#2874f0]" />
            Member Management (L6 Team Lead / L7 Staff)
          </h1>
          <p className="text-sm text-slate-500">
            Create Team Leads (L6) under Managers (L5) and Staff (L7) under Team
            Leads (L6).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canProvision && (
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-1.5 bg-white text-xs"
              onClick={() => setIsImportOpen(true)}
            >
              <Upload className="h-4 w-4" />
              Bulk Import
            </Button>
          )}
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

          {canProvision && (
          <Dialog
            open={isCreateOpen}
            onOpenChange={(open) => {
              setIsCreateOpen(open);
              if (!open) {
                setTier("");
                setReportingTo("");
                setReportingToLabel("");
              }
            }}
          >
            <DialogTrigger
              render={
                <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg self-start" />
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Create Member
            </DialogTrigger>

            <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-2xl bg-white">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900">
                  Create Member Account
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Select a Manager (L5) to create a Team Lead (L6), or a Team
                  Lead (L6) to create Staff (L7).
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleCreate}
                autoComplete="off"
                className="space-y-3 pt-2"
              >
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <Label className="text-xs font-semibold text-slate-800">
                    Step 1: Select Hierarchy Tier *
                  </Label>
                  <InfiniteScrollSelect
                    value={tier}
                    onChange={(v) => {
                      const next = v as MemberTier;
                      setTier(next);
                      setReportingTo("");
                      setReportingToLabel("");
                      setRoleTitle(next === "TEAM_LEAD" ? "Team Lead" : "Staff");
                    }}
                    placeholder="Choose Team Lead (L6) or Staff (L7)..."
                    onSearchChange={setTierSearch}
                    options={tierOptions}
                    fetchNextPage={noopFetchNext}
                    selectedLabel={
                      allowedTiers.find((t) => t.value === tier)?.label
                    }
                  />
                </div>

                {tier && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <Label className="text-xs font-semibold text-slate-800">
                      {tier === "TEAM_LEAD"
                        ? "Step 2: Reporting To (Manager L5) *"
                        : "Step 2: Reporting To (Team Lead L6) *"}
                    </Label>
                    <InfiniteScrollSelect
                      value={reportingTo}
                      onChange={(val, lbl) => {
                        setReportingTo(val);
                        if (lbl) setReportingToLabel(lbl);
                      }}
                      placeholder={
                        tier === "TEAM_LEAD"
                          ? "Select L5 Manager (with Org & Dept)..."
                          : "Select L6 Team Lead (with Org & Dept)..."
                      }
                      onSearchChange={setMgrSearch}
                      options={createManagerOptions}
                      fetchNextPage={noopFetchNext}
                      selectedLabel={reportingToLabel}
                    />
                    {createManagerOptions.length === 0 && (
                      <p className="text-[11px] text-amber-700">
                        {tier === "TEAM_LEAD"
                          ? "No Manager (L5) found. Please create a Manager in Manager Setup first."
                          : "No Team Lead (L6) found. Please create a Team Lead under a Manager first."}
                      </p>
                    )}
                  </div>
                )}

                {tier && reportingTo && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Full Name</Label>
                        <Input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Amit Kulkarni"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          Official Email
                        </Label>
                        <Input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="amit@company.com"
                          required
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">
                          Designation / Role Title
                        </Label>
                        <Input
                          value={roleTitle}
                          onChange={(e) => setRoleTitle(e.target.value)}
                          placeholder="e.g. Tech Lead"
                          required
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Mobile</Label>
                        <Input
                          value={mobile}
                          onChange={(e) => setMobile(e.target.value)}
                          placeholder="+91 98..."
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-xs font-semibold">Password</Label>
                      <PasswordInput
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="Min 6 chars"
                        autoComplete="new-password"
                        minLength={6}
                        required
                      />
                    </div>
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
                    disabled={!tier || !reportingTo}
                    className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                  >
                    Create Member
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
        </div>
      </div>

      {/* View Switcher & Tier Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 flex-wrap">
          {(["ALL", "TEAM_LEAD", "STAFF"] as const).map((t) => (
            <Button
              key={t}
              type="button"
              size="sm"
              variant={tierFilter === t ? "default" : "outline"}
              className={
                tierFilter === t
                  ? "h-8 text-xs bg-[#1e2330] text-white"
                  : "h-8 text-xs"
              }
              onClick={() => {
                setTierFilter(t);
                setPagination((p) => ({ ...p, pageIndex: 0 }));
              }}
            >
              {t === "ALL"
                ? "All Team & Staff"
                : t === "TEAM_LEAD"
                  ? "L6 Team Leads"
                  : "L7 Staff"}
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg p-1 self-start">
          <Button
            type="button"
            size="sm"
            variant={activeTab === "table" ? "default" : "ghost"}
            className="h-7 text-xs px-2.5"
            onClick={() => setActiveTab("table")}
          >
            <List className="h-3.5 w-3.5 mr-1" />
            Directory
          </Button>
          <Button
            type="button"
            size="sm"
            variant={activeTab === "tree" ? "default" : "ghost"}
            className="h-7 text-xs px-2.5"
            onClick={() => setActiveTab("tree")}
          >
            <GitFork className="h-3.5 w-3.5 mr-1" />
            Hierarchy Chart
          </Button>
        </div>
      </div>

      {activeTab === "table" ? (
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
          searchPlaceholder="Search name, email, Employee ID, team..."
          isLoading={isLoading}
          ariaLabel="Member management table"
          allowAllRows
        />
      ) : (
        <div className="bg-slate-50/70 border border-slate-200/80 rounded-xl p-4">
          {tree.length === 0 ? (
            <p className="text-center text-sm text-slate-500 py-8">
              No hierarchy relationships found yet. Create Managers, Team Leads,
              and Staff to build your department tree.
            </p>
          ) : (
            tree.map((root) => <TreeNodeCard key={root._id} node={root} />)
          )}
        </div>
      )}

      {/* Edit Member Modal */}
      <Dialog
        open={Boolean(editingRow)}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Member Profile
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update role, reporting manager, team, or reset password.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleUpdate}
            autoComplete="off"
            className="space-y-3 pt-2"
          >
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Hierarchy Tier *</Label>
              <InfiniteScrollSelect
                value={editTier}
                onChange={(v) => {
                  setEditTier(v as MemberTier);
                  setEditReportingTo("");
                  setEditReportingToLabel("");
                }}
                placeholder="Select Tier"
                onSearchChange={setTierSearch}
                options={tierOptions}
                fetchNextPage={noopFetchNext}
                selectedLabel={
                  allowedTiers.find((t) => t.value === editTier)?.label
                }
              />
            </div>

            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <Label className="text-xs font-semibold text-slate-800">
                {editTier === "TEAM_LEAD"
                  ? "Reporting To (Manager L5) *"
                  : "Reporting To (Team Lead L6) *"}
              </Label>
              <InfiniteScrollSelect
                value={editReportingTo}
                onChange={(val, lbl) => {
                  setEditReportingTo(val);
                  if (lbl) setEditReportingToLabel(lbl);
                }}
                placeholder={
                  editTier === "TEAM_LEAD"
                    ? "Select L5 Manager..."
                    : "Select L6 Team Lead..."
                }
                onSearchChange={setMgrSearch}
                options={editManagerOptions}
                fetchNextPage={noopFetchNext}
                selectedLabel={editReportingToLabel}
              />
            </div>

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
                <Label className="text-xs font-semibold">Official Email</Label>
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
                <Label className="text-xs font-semibold">
                  Designation / Role Title
                </Label>
                <Input
                  value={editRoleTitle}
                  onChange={(e) => setEditRoleTitle(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Mobile</Label>
                <Input
                  value={editMobile}
                  onChange={(e) => setEditMobile(e.target.value)}
                />
              </div>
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

      <ExportColumnsDialog
        format={exportFormat}
        onOpenChange={(open) => {
          if (!open) setExportFormat(null);
        }}
        columns={EXPORT_COLUMNS}
        storageKey="novacrm-members-export-columns"
        busy={exporting}
        onConfirm={handleExport}
      />

      <MemberImportDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
        onImported={async () => {
          await queryClient.invalidateQueries({ queryKey: ["members"] });
        }}
      />
    </div>
  );
}
