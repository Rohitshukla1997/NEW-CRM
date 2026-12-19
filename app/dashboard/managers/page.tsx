"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Pencil,
  Plus,
  Power,
  ShieldAlert,
  Trash2,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { PasswordRevealCell } from "@/components/ui/password-reveal-cell";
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
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { useSessionUser } from "@/components/providers/session-user-provider";

interface ManagerRow {
  _id: string;
  employeeId?: string;
  name: string;
  email: string;
  mobile?: string;
  roleCode: string;
  roleTitle: string;
  tier: "MANAGER";
  hierarchyLevel: number;
  department: string;
  orgUnitName?: string;
  teamName?: string;
  reportingTo?: string;
  reportingToName?: string;
  reportingToTier?: string;
  isActive: boolean;
  hasStoredPassword?: boolean;
  createdAt: string;
}

interface DeptHeadOption {
  _id: string;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  roleTitle: string;
  department?: string;
  orgUnitName: string;
}

export default function ManagerSetupPage() {
  const queryClient = useQueryClient();
  const me = useSessionUser();


  const actorLevel = me?.hierarchyLevel ?? 0;
  const canManage = actorLevel <= 4;

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [employeeId, setEmployeeId] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [password, setPassword] = useState("");
  const [roleTitle, setRoleTitle] = useState("Manager");
  const [teamName, setTeamName] = useState("");
  const [reportingTo, setReportingTo] = useState("");
  const [reportingToLabel, setReportingToLabel] = useState("");

  // Edit modal state
  const [editingRow, setEditingRow] = useState<ManagerRow | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editRoleTitle, setEditRoleTitle] = useState("");
  const [editTeamName, setEditTeamName] = useState("");
  const [editReportingTo, setEditReportingTo] = useState("");
  const [editReportingToLabel, setEditReportingToLabel] = useState("");
  const [editPassword, setEditPassword] = useState("");

  const [mgrSearch, setMgrSearch] = useState("");
  const noopFetchNext = () => {};

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-managers",
    initialPageSize: 10,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["managers-setup", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        tier: "MANAGER",
        sort: apiParams.sort ?? "createdAt",
        order: apiParams.order ?? "desc",
      });
      const res = await fetch(`/api/v1/members?${qs.toString()}`);
      if (!res.ok) {
        const err = (await res.json()) as { reason?: string; error?: string };
        throw new Error(err.reason ?? err.error ?? "Access denied");
      }
      return (await res.json()) as {
        data: ManagerRow[];
        meta: { page: number; limit: number; total: number; totalPages: number };
        options: { reportingManagers: DeptHeadOption[] };
      };
    },
  });

  const deptHeadOptions = useMemo(() => {
    const list = data?.options?.reportingManagers ?? [];
    const q = mgrSearch.trim().toLowerCase();
    return list
      .filter((m) => m.hierarchyLevel === 4)
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          m.roleTitle.toLowerCase().includes(q) ||
          m.orgUnitName.toLowerCase().includes(q) ||
          (m.department ?? "").toLowerCase().includes(q)
      )
      .map((m) => {
        const orgOrDept = m.orgUnitName || m.department || "";
        return {
          value: m._id,
          label: `${m.name} (L4 · ${m.roleTitle}${orgOrDept ? ` · ${orgOrDept}` : ""})`,
        };
      });
  }, [data?.options?.reportingManagers, mgrSearch]);

  const invalidateAll = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["managers-setup"] }),
      queryClient.invalidateQueries({ queryKey: ["members"] }),
    ]);
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingTo) {
      toast.error("Please select a Department Head (L4) in Reporting To");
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
        tier: "MANAGER",
        roleTitle: roleTitle.trim(),
        teamName: teamName.trim(),
        reportingTo,
      }),
    });
    const payload = (await res.json()) as { error?: string; reason?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Failed to create Manager");
      return;
    }

    toast.success(`Created L5 Manager profile for ${name.trim()}`);
    setIsCreateOpen(false);
    setEmployeeId("");
    setName("");
    setEmail("");
    setMobile("");
    setPassword("");
    setTeamName("");
    setReportingTo("");
    setReportingToLabel("");
    await invalidateAll();
  };

  const openEditModal = (row: ManagerRow) => {
    setEditingRow(row);
    setEditName(row.name);
    setEditEmail(row.email);
    setEditMobile(row.mobile ?? "");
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
      tier: "MANAGER",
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

    toast.success(`Updated Manager ${editName.trim()}`);
    setEditingRow(null);
    await invalidateAll();
  };

  const toggleStatus = async (row: ManagerRow) => {
    const res = await fetch("/api/v1/members", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: row._id, isActive: !row.isActive }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`${row.name} is now ${!row.isActive ? "Active" : "Suspended"}`);
    await invalidateAll();
  };

  const deleteManager = async (row: ManagerRow) => {
    const res = await fetch(`/api/v1/members?id=${row._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete Manager");
      return;
    }
    toast.success(`Deleted ${row.name}`);
    await invalidateAll();
  };

  const columns = useMemo<ColumnDef<ManagerRow>[]>(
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
        header: ({ column }) => (
          <DataTableColumnHeader
            column={column}
            title="Role"
            className="justify-center"
          />
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700 whitespace-nowrap">
            {row.original.roleTitle}
          </div>
        ),
      },
      {
        accessorKey: "hierarchyLevel",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Level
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
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Department Head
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
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Org Unit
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
        accessorKey: "teamName",
        header: () => (
          <div className="text-center text-xs font-semibold text-slate-700 whitespace-nowrap">
            Team
          </div>
        ),
        cell: ({ row }) => (
          <div className="text-center text-sm text-slate-700 whitespace-nowrap">
            {row.original.teamName || (
              <span className="text-slate-400">—</span>
            )}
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
          canManage ? (
            <div className="flex items-center justify-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => openEditModal(row.original)}
                aria-label="Edit manager"
              >
                <Pencil className="h-3.5 w-3.5 text-slate-700" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-7 w-7"
                onClick={() => toggleStatus(row.original)}
                aria-label="Toggle status"
              >
                <Power
                  className={
                    row.original.isActive
                      ? "h-3.5 w-3.5 text-amber-600"
                      : "h-3.5 w-3.5 text-emerald-600"
                  }
                />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-7 w-7 text-red-600 hover:bg-red-50"
                onClick={() => deleteManager(row.original)}
                aria-label="Delete manager"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ) : (
            <div className="text-center text-[11px] text-slate-400">
              View Only
            </div>
          ),
      },
    ],
    [canManage]
  );

  if (error || (me && actorLevel > 4)) {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-rose-800 flex items-center gap-3">
        <ShieldAlert className="h-5 w-5 shrink-0" />
        <div>
          <p className="font-semibold text-sm">Manager Setup Restricted</p>
          <p className="text-xs mt-0.5">
            {error
              ? (error as Error).message
              : "Only SuperAdmin, Director, CEO, C-Suite, or Department Head (L4) can manage Managers (L5)."}
          </p>
        </div>
      </div>
    );
  }

  const meta = data?.meta;

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-[#2874f0]" />
            Manager Setup (Level 5)
          </h1>
          <p className="text-sm text-slate-500">
            Create and manage L5 Managers under Department Heads (L4). Team
            Leads and Staff are created inside Member Management.
          </p>
        </div>

        {canManage && (
          <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
            <DialogTrigger
              render={
                <Button className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg self-start" />
              }
            >
              <Plus className="mr-1.5 h-4 w-4" />
              Create Manager
            </DialogTrigger>

            <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-2xl bg-white">
              <DialogHeader>
                <DialogTitle className="text-lg font-bold text-slate-900">
                  Create Manager (Level 5)
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Select the Department Head (L4) this Manager reports to.
                </DialogDescription>
              </DialogHeader>

              <form
                onSubmit={handleCreate}
                autoComplete="off"
                className="space-y-3 pt-2"
              >
                <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                  <Label className="text-xs font-semibold text-slate-800">
                    Reporting To (Department Head L4) *
                  </Label>
                  <InfiniteScrollSelect
                    value={reportingTo}
                    onChange={(val, lbl) => {
                      setReportingTo(val);
                      if (lbl) setReportingToLabel(lbl);
                    }}
                    placeholder="Select Department Head (L4)..."
                    onSearchChange={setMgrSearch}
                    options={deptHeadOptions}
                    fetchNextPage={noopFetchNext}
                    selectedLabel={reportingToLabel}
                  />
                </div>

                {reportingTo && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-xs font-semibold">Full Name</Label>
                        <Input
                          value={name}
                          onChange={(e) => setName(e.target.value)}
                          placeholder="e.g. Rajesh Nair"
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
                          placeholder="manager@company.com"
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
                          placeholder="e.g. Engineering Manager"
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
                    disabled={!reportingTo}
                    className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                  >
                    Create Manager
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        )}
      </div>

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
        searchPlaceholder="Search manager name, email, Employee ID, team..."
        isLoading={isLoading}
        ariaLabel="Manager setup table"
      />

      {/* Edit Manager Modal */}
      <Dialog
        open={Boolean(editingRow)}
        onOpenChange={(open) => {
          if (!open) setEditingRow(null);
        }}
      >
        <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-2xl bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-slate-900">
              Edit Manager (Level 5)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Update Manager details, reporting Department Head (L4), or reset
              password.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleUpdate}
            autoComplete="off"
            className="space-y-3 pt-2"
          >
            <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <Label className="text-xs font-semibold text-slate-800">
                Reporting To (Department Head L4) *
              </Label>
              <InfiniteScrollSelect
                value={editReportingTo}
                onChange={(val, lbl) => {
                  setEditReportingTo(val);
                  if (lbl) setEditReportingToLabel(lbl);
                }}
                placeholder="Select Department Head (L4)..."
                onSearchChange={setMgrSearch}
                options={deptHeadOptions}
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
    </div>
  );
}
