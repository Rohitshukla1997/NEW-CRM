"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { Crown, Pencil, Plus, Power, ShieldAlert, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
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
import { useDataTable } from "@/hooks/use-data-table";

interface DirectorProfile {
  _id: string;
  name: string;
  email: string;
  roleCode: "DIRECTOR";
  roleTitle: string;
  hierarchyLevel: number;
  isActive: boolean;
  createdAt: string;
}

interface DirectorsResponse {
  data: DirectorProfile[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
    directorCount: number;
    limits: {
      maxDirectors: number;
    };
  };
}

export default function SuperAdminDirectorsPage() {
  const queryClient = useQueryClient();

  // Create modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [roleTitle, setRoleTitle] = useState("Managing Director");

  // Edit modal state
  const [editingDirector, setEditingDirector] = useState<DirectorProfile | null>(null);
  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRoleTitle, setEditRoleTitle] = useState("Managing Director");
  const [editPassword, setEditPassword] = useState("");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-superadmin-directors",
    initialPageSize: 10,
  });

  const { data, isLoading, error } = useQuery({
    queryKey: ["superadmin-directors", apiParams],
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
      return (await res.json()) as DirectorsResponse;
    },
  });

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
    await queryClient.invalidateQueries({ queryKey: ["superadmin-directors"] });
  };

  const openEditModal = (director: DirectorProfile) => {
    setEditingDirector(director);
    setEditName(director.name);
    setEditEmail(director.email);
    setEditRoleTitle(director.roleTitle);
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
          <div className="text-center">
            <p className="text-sm font-semibold text-slate-900">
              {row.original.name}
            </p>
            <p className="font-mono text-xs text-slate-500">
              {row.original.email}
            </p>
          </div>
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
          <div className="flex justify-center">
            <Badge variant="outline" className="text-xs font-semibold">
              {row.original.roleCode} &middot; {row.original.roleTitle}
            </Badge>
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
          <div className="flex justify-center">
            <Badge
              variant="outline"
              className={
                row.original.isActive
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                  : "bg-red-50 text-red-700 border-red-200"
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
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => openEditModal(director)}
                title={`Edit ${director.name}`}
                aria-label={`Edit ${director.name}`}
                className="h-8 w-8"
              >
                <Pencil className="h-3.5 w-3.5 text-slate-700" />
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => handleToggleStatus(director)}
                title={
                  director.isActive
                    ? `Suspend ${director.name}`
                    : `Activate ${director.name}`
                }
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
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => handleDelete(director)}
                title={`Delete ${director.name}`}
                aria-label={`Delete ${director.name}`}
                className="h-8 w-8 text-red-600 hover:text-red-700 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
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
              Directors: {meta.directorCount}/{meta.limits.maxDirectors}
            </Badge>
          )}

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
                  <Label className="text-xs font-semibold">Password</Label>
                  <Input
                    type="password"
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
              <Label className="text-xs font-semibold">
                New Password (Optional)
              </Label>
              <Input
                type="password"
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
