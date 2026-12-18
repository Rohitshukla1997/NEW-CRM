"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckSquare,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCheck,
} from "lucide-react";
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
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";

interface TaskItem {
  _id: string;
  title: string;
  description: string;
  department: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";
  dueAt: string;
  createdAt: string;
}

interface ActorContextResponse {
  data: {
    actor: {
      id: string;
      name: string;
      roleTitle: string;
      hierarchyLevel: number;
      department: string;
    };
  };
}

const PRIORITY_STYLES: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-700 border-slate-200",
  MEDIUM: "bg-sky-50 text-sky-700 border-sky-200",
  HIGH: "bg-amber-50 text-amber-700 border-amber-200",
  URGENT: "bg-rose-50 text-rose-700 border-rose-200",
};

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
  COMPLETED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  OVERDUE: "bg-rose-50 text-rose-700 border-rose-200",
  CANCELLED: "bg-slate-100 text-slate-600 border-slate-200",
};

export default function SelfTaskAssignPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [dueAt, setDueAt] = useState("");
  const [saving, setSaving] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-self-tasks-table",
    initialPageSize: 10,
  });

  const { data: ctxData } = useQuery<ActorContextResponse>({
    queryKey: ["task-assignees-context"],
    queryFn: async () => {
      const res = await fetch("/api/v1/tasks/assignees");
      if (!res.ok) throw new Error("Failed to load context");
      return res.json();
    },
  });

  const { data: tasksData, isLoading } = useQuery<{
    data: TaskItem[];
    meta: { total: number };
    stats: {
      total: number;
      pending: number;
      inProgress: number;
      completed: number;
      overdue: number;
    };
  }>({
    queryKey: ["self-tasks-list", apiParams, statusFilter, priorityFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        selfOnly: "true",
        status: statusFilter,
        priority: priorityFilter,
      });
      const res = await fetch(`/api/v1/tasks?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load self tasks");
      return res.json();
    },
  });

  const actor = ctxData?.data?.actor;
  const stats = tasksData?.stats ?? {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    overdue: 0,
  };

  const openCreate = () => {
    setEditingTask(null);
    setTitle("");
    setDescription("");
    setPriority("MEDIUM");
    setDueAt(new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 16));
    setDialogOpen(true);
  };

  const openEdit = (task: TaskItem) => {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description ?? "");
    setPriority(task.priority);
    setDueAt(task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : "");
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Task title is required");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/v1/tasks", {
        method: editingTask ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingTask
            ? {
                id: editingTask._id,
                title: title.trim(),
                description: description.trim(),
                priority,
                dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
              }
            : {
                taskMode: "SELF",
                title: title.trim(),
                description: description.trim(),
                priority,
                dueAt: dueAt ? new Date(dueAt).toISOString() : undefined,
                dueHours: 24,
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save self task");
        return;
      }
      toast.success(editingTask ? "Self task updated" : "Self task created");
      setDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["self-tasks-list"] });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (id: string, status: TaskItem["status"]) => {
    const res = await fetch("/api/v1/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success(`Marked ${status.replace("_", " ")}`);
    await queryClient.invalidateQueries({ queryKey: ["self-tasks-list"] });
  };

  const handleDelete = async (task: TaskItem) => {
    if (!confirm(`Delete self task "${task.title}"?`)) return;
    const res = await fetch(`/api/v1/tasks?id=${task._id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete self task");
      return;
    }
    toast.success("Self task deleted");
    await queryClient.invalidateQueries({ queryKey: ["self-tasks-list"] });
  };

  const columns = useMemo<ColumnDef<TaskItem>[]>(
    () => [
      {
        accessorKey: "title",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Self Task" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5 max-w-[340px]">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {row.original.title}
            </p>
            {row.original.description && (
              <p className="text-xs text-slate-500 truncate">
                {row.original.description}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "priority",
        header: "Priority",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={`text-xs font-semibold ${PRIORITY_STYLES[row.original.priority] ?? ""}`}
          >
            {row.original.priority}
          </Badge>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Select
            value={row.original.status}
            onValueChange={(val) =>
              handleStatusChange(row.original._id, val as TaskItem["status"])
            }
          >
            <SelectTrigger
              className={`h-7 w-[132px] text-xs font-medium ${STATUS_STYLES[row.original.status] ?? ""}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="PENDING">PENDING</SelectItem>
              <SelectItem value="IN_PROGRESS">IN PROGRESS</SelectItem>
              <SelectItem value="COMPLETED">COMPLETED</SelectItem>
              <SelectItem value="OVERDUE">OVERDUE</SelectItem>
              <SelectItem value="CANCELLED">CANCELLED</SelectItem>
            </SelectContent>
          </Select>
        ),
      },
      {
        accessorKey: "dueAt",
        header: "Due Date",
        cell: ({ row }) => (
          <span className="text-xs text-slate-600 whitespace-nowrap">
            {row.original.dueAt
              ? new Date(row.original.dueAt).toLocaleDateString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                })
              : "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => (
          <div className="flex items-center justify-center gap-1">
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-slate-600 hover:text-slate-900"
              onClick={() => openEdit(row.original)}
              title="Edit"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
              onClick={() => handleDelete(row.original)}
              title="Delete"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-[#2874f0]" />
              Self Task Assign
            </h1>
            {actor && (
              <Badge
                variant="outline"
                className="bg-slate-900 text-white border-slate-900 text-xs font-medium"
              >
                <ShieldCheck className="h-3 w-3 mr-1" />
                L{actor.hierarchyLevel} · {actor.roleTitle}
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Create and track tasks assigned directly to yourself across any role (L2–L7).
          </p>
        </div>

        <Button
          size="sm"
          className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
          onClick={openCreate}
        >
          <Plus className="h-4 w-4" />
          Create Self Task
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Self Tasks</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-amber-600">Pending</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.pending}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-blue-600">In Progress</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.inProgress}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Completed</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.completed}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-rose-600">Overdue</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.overdue}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Statuses">
              {statusFilter === "ALL" ? "All Statuses" : statusFilter.replace("_", " ")}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="PENDING">Pending</SelectItem>
            <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
            <SelectItem value="COMPLETED">Completed</SelectItem>
            <SelectItem value="OVERDUE">Overdue</SelectItem>
            <SelectItem value="CANCELLED">Cancelled</SelectItem>
          </SelectContent>
        </Select>

        <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[145px] h-9 text-xs">
            <SelectValue placeholder="All Priorities">
              {priorityFilter === "ALL" ? "All Priorities" : priorityFilter}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Priorities</SelectItem>
            <SelectItem value="LOW">Low</SelectItem>
            <SelectItem value="MEDIUM">Medium</SelectItem>
            <SelectItem value="HIGH">High</SelectItem>
            <SelectItem value="URGENT">Urgent</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <DataTable
          columns={columns}
          data={tasksData?.data ?? []}
          pageCount={Math.max(
            1,
            Math.ceil((tasksData?.meta?.total ?? 0) / pagination.pageSize)
          )}
          totalCount={tasksData?.meta?.total ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search self tasks..."
          isLoading={isLoading}
        />
      </div>

      {/* Create / Edit Self Task Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#2874f0]" />
              {editingTask ? "Edit Self Task" : "Create Self Task"}
            </DialogTitle>
            <DialogDescription>
              Assigned directly to {actor?.name ?? "you"} (L{actor?.hierarchyLevel ?? ""} · {actor?.roleTitle ?? ""}).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Task Title</Label>
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Review monthly department KPIs"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={priority}
                  onValueChange={(v) =>
                    setPriority(v as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="LOW">LOW</SelectItem>
                    <SelectItem value="MEDIUM">MEDIUM</SelectItem>
                    <SelectItem value="HIGH">HIGH</SelectItem>
                    <SelectItem value="URGENT">URGENT</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Due Date &amp; Time</Label>
                <Input
                  type="datetime-local"
                  value={dueAt}
                  onChange={(e) => setDueAt(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Description / Notes</Label>
              <textarea
                value={description}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDescription(e.target.value)}
                placeholder="Details for your self task..."
                rows={3}
                className="flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={saving}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {saving ? "Saving..." : editingTask ? "Save Changes" : "Create Self Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
