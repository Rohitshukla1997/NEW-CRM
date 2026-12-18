"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckSquare,
  ListTodo,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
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

interface EligibleAssignee {
  id: string;
  name: string;
  email: string;
  roleCode: string;
  roleTitle: string;
  tier: string;
  hierarchyLevel: number;
  department: string;
  orgUnitId: string;
  orgUnitName: string;
  managerId: string;
}

const LEVEL_FILTER_LABELS: Record<number, string> = {
  2: "Level 2 · CEO",
  3: "Level 3 · C-Suite",
  4: "Level 4 · Dept Head",
  5: "Level 5 · Manager",
  6: "Level 6 · Team Lead",
  7: "Level 7 · Staff",
};

interface OrgUnitOption {
  id: string;
  organizationName: string;
  name: string;
}

interface AssigneesContextResponse {
  data: {
    actor: {
      id: string;
      name: string;
      email: string;
      roleCode: string;
      roleTitle: string;
      tier: string;
      hierarchyLevel: number;
      department: string;
      orgUnitName: string;
    };
    canCreateSection: boolean;
    canAssignTasks: boolean;
    eligibleAssignees: EligibleAssignee[];
    orgUnits: OrgUnitOption[];
  };
}

interface TaskItem {
  _id: string;
  sectionId?: string | null;
  sectionName: string;
  title: string;
  description: string;
  department: string;
  organizationName: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";
  assigneeId?: string | null;
  assigneeName: string;
  assigneeRoleTitle: string;
  assigneeHierarchyLevel: number;
  assignedById?: string | null;
  assignedByName: string;
  assignedByHierarchyLevel: number;
  dueAt: string;
  createdAt: string;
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

export default function TaskManagementSystemPage() {
  const queryClient = useQueryClient();

  // Draft filter states (only hit API when Apply is clicked)
  const [draftSelectedByLevel, setDraftSelectedByLevel] = useState<Record<number, string>>({});
  const [draftStatusFilter, setDraftStatusFilter] = useState<string>("ALL");
  const [draftPriorityFilter, setDraftPriorityFilter] = useState<string>("ALL");
  const [draftScopeFilter, setDraftScopeFilter] = useState<string>("all");

  // Applied filter states
  const [appliedFilters, setAppliedFilters] = useState({
    targetUserId: "ALL",
    statusFilter: "ALL",
    priorityFilter: "ALL",
    scopeFilter: "all",
  });

  // Task modal state
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [taskMode, setTaskMode] = useState<"ASSIGN" | "SELF">("ASSIGN");
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [savingTask, setSavingTask] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-task-system-table",
    initialPageSize: 10,
  });

  const { data: ctxData } = useQuery<AssigneesContextResponse>({
    queryKey: ["task-assignees-context"],
    queryFn: async () => {
      const res = await fetch("/api/v1/tasks/assignees");
      if (!res.ok) throw new Error("Failed to load hierarchy context");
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
    queryKey: [
      "tasks-list",
      apiParams,
      appliedFilters,
    ],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        targetUserId: appliedFilters.targetUserId,
        status: appliedFilters.statusFilter,
        priority: appliedFilters.priorityFilter,
        scopeFilter: appliedFilters.scopeFilter,
      });
      const res = await fetch(`/api/v1/tasks?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load tasks");
      return res.json();
    },
  });

  const actor = ctxData?.data?.actor;
  const canAssignTasks = ctxData?.data?.canAssignTasks ?? false;
  const eligibleAssignees = ctxData?.data?.eligibleAssignees ?? [];

  // Cascading hierarchy levels strictly below actor.hierarchyLevel up to L7
  const actorLevel = actor?.hierarchyLevel ?? 7;
  const cascadeLevels = useMemo(() => {
    const levels: number[] = [];
    const start = Math.max(2, actorLevel + 1);
    if (actorLevel < 7) {
      levels.push(start);
      for (let l = start + 1; l <= 7; l++) {
        if (draftSelectedByLevel[l - 1] && draftSelectedByLevel[l - 1] !== "ALL") {
          levels.push(l);
        } else {
          break;
        }
      }
    }
    return levels;
  }, [actorLevel, draftSelectedByLevel]);

  const getOptionsForLevel = (lvl: number): EligibleAssignee[] => {
    const start = Math.max(2, actorLevel + 1);
    const atLevel = eligibleAssignees.filter((u) => u.hierarchyLevel === lvl);
    if (lvl === start) return atLevel;

    const parentId = draftSelectedByLevel[lvl - 1];
    if (!parentId || parentId === "ALL") return [];

    // Direct reports under parentId
    const directReports = atLevel.filter((u) => u.managerId === parentId);
    if (directReports.length > 0) return directReports;

    // Fallback: match same orgUnit/department as the selected parent user
    const parentUser = eligibleAssignees.find((u) => u.id === parentId);
    if (!parentUser) return [];
    return atLevel.filter(
      (u) =>
        (parentUser.orgUnitId && u.orgUnitId === parentUser.orgUnitId) ||
        (parentUser.department && u.department === parentUser.department)
    );
  };

  const handleLevelSelect = (lvl: number, value: string) => {
    setDraftSelectedByLevel((prev) => {
      const next: Record<number, string> = {};
      for (const [k, v] of Object.entries(prev)) {
        const numK = Number(k);
        if (numK < lvl) next[numK] = v;
      }
      if (value && value !== "ALL") {
        next[lvl] = value;
      }
      return next;
    });
  };

  const handleApplyFilters = () => {
    let deepestUserId = "ALL";
    for (let l = 7; l >= 2; l--) {
      if (draftSelectedByLevel[l] && draftSelectedByLevel[l] !== "ALL") {
        deepestUserId = draftSelectedByLevel[l];
        break;
      }
    }
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setAppliedFilters({
      targetUserId: deepestUserId,
      statusFilter: draftStatusFilter,
      priorityFilter: draftPriorityFilter,
      scopeFilter: draftScopeFilter,
    });
  };

  const handleResetFilters = () => {
    setDraftSelectedByLevel({});
    setDraftScopeFilter("all");
    setDraftStatusFilter("ALL");
    setDraftPriorityFilter("ALL");
    setPagination((prev) => ({ ...prev, pageIndex: 0 }));
    setAppliedFilters({
      targetUserId: "ALL",
      statusFilter: "ALL",
      priorityFilter: "ALL",
      scopeFilter: "all",
    });
  };
  const stats = tasksData?.stats ?? {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    overdue: 0,
  };

  const openAssignTask = () => {
    setEditingTask(null);
    setTaskMode(canAssignTasks ? "ASSIGN" : "SELF");
    setTaskAssigneeId(eligibleAssignees[0]?.id ?? "");
    setTaskTitle("");
    setTaskDesc("");
    setTaskPriority("MEDIUM");
    const tomorrow = new Date(Date.now() + 24 * 3600 * 1000)
      .toISOString()
      .slice(0, 16);
    setTaskDueAt(tomorrow);
    setTaskDialogOpen(true);
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setTaskMode(
      actor && task.assigneeId === actor.id && task.assignedById === actor.id
        ? "SELF"
        : "ASSIGN"
    );
    setTaskAssigneeId(task.assigneeId ?? "");
    setTaskTitle(task.title);
    setTaskDesc(task.description ?? "");
    setTaskPriority(task.priority);
    setTaskDueAt(
      task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : ""
    );
    setTaskDialogOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (taskMode === "ASSIGN" && !taskAssigneeId) {
      toast.error("Please select a lower-role assignee");
      return;
    }
    if (!taskTitle.trim()) {
      toast.error("Task title is required");
      return;
    }

    setSavingTask(true);
    try {
      const res = await fetch("/api/v1/tasks", {
        method: editingTask ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingTask
            ? {
                id: editingTask._id,
                assigneeId: taskMode === "ASSIGN" ? taskAssigneeId : undefined,
                title: taskTitle.trim(),
                description: taskDesc.trim(),
                priority: taskPriority,
                dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : undefined,
              }
            : {
                taskMode,
                assigneeId: taskMode === "ASSIGN" ? taskAssigneeId : "",
                title: taskTitle.trim(),
                description: taskDesc.trim(),
                priority: taskPriority,
                dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : undefined,
                dueHours: 24,
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save task");
        return;
      }
      toast.success(
        editingTask
          ? "Task updated"
          : taskMode === "SELF"
            ? "Self task created"
            : "Task assigned to lower role"
      );
      setTaskDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["tasks-list"] });
    } finally {
      setSavingTask(false);
    }
  };

  const handleStatusChange = async (
    id: string,
    status: TaskItem["status"]
  ) => {
    const res = await fetch("/api/v1/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to update status");
      return;
    }
    toast.success(`Task marked ${status.replace("_", " ")}`);
    await queryClient.invalidateQueries({ queryKey: ["tasks-list"] });
    await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!confirm(`Delete task "${task.title}"?`)) return;
    const res = await fetch(`/api/v1/tasks?id=${task._id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to delete task");
      return;
    }
    toast.success("Task deleted");
    await queryClient.invalidateQueries({ queryKey: ["tasks-list"] });
    await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
  };

  const columns = useMemo<ColumnDef<TaskItem>[]>(
    () => [
      {
        accessorKey: "title",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Task" />
        ),
        cell: ({ row }) => (
          <div className="space-y-1 max-w-[280px]">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {row.original.title}
            </p>
            {row.original.department && (
              <span className="text-[11px] text-slate-500">
                {row.original.department}
              </span>
            )}
          </div>
        ),
      },
      {
        accessorKey: "assigneeName",
        header: "Assigned To (Lower Role)",
        cell: ({ row }) => (
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-medium text-slate-900">
                {row.original.assigneeName}
              </span>
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 bg-indigo-50 text-indigo-700 border-indigo-200"
              >
                L{row.original.assigneeHierarchyLevel ?? 7}
              </Badge>
            </div>
            {row.original.assigneeRoleTitle && (
              <p className="text-xs text-slate-500">
                {row.original.assigneeRoleTitle}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "assignedByName",
        header: "Assigned By",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-slate-700">
              {row.original.assignedByName || "System"}
            </span>
            <Badge
              variant="outline"
              className="text-[10px] px-1.5 py-0 bg-slate-50 text-slate-600"
            >
              L{row.original.assignedByHierarchyLevel ?? 0}
            </Badge>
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
        cell: ({ row }) => {
          const canManage =
            actor &&
            (actor.hierarchyLevel <= 2 ||
              row.original.assignedById === actor.id ||
              actor.hierarchyLevel < row.original.assigneeHierarchyLevel);
          return (
            <div className="flex items-center justify-center gap-1">
              {canManage && (
                <>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-slate-600 hover:text-slate-900"
                    onClick={() => openEditTask(row.original)}
                    title="Edit Task"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    onClick={() => handleDeleteTask(row.original)}
                    title="Delete Task"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
            </div>
          );
        },
      },
    ],
    [actor]
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <CheckSquare className="h-5 w-5 text-[#2874f0]" />
              Task Management System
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
            Module 1: Assign tasks from upper roles (L2–L6) to lower roles (L3–L7) or create self tasks.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Link href="/dashboard/tasks/todos">
            <Button variant="outline" size="sm" className="gap-1.5">
              <ListTodo className="h-4 w-4 text-[#2874f0]" />
              My To-Do List
            </Button>
          </Link>
          <Button
            size="sm"
            className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
            onClick={openAssignTask}
          >
            <Plus className="h-4 w-4" />
            Create Task
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total Tasks</p>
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

      {/* Cascading Hierarchy & Status Filters */}
      <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {cascadeLevels.map((lvl) => {
            const opts = getOptionsForLevel(lvl);
            const selectedVal = draftSelectedByLevel[lvl] ?? "ALL";
            const selectedUser = opts.find((o) => o.id === selectedVal);
            return (
              <Select
                key={lvl}
                value={selectedVal}
                onValueChange={(v) => handleLevelSelect(lvl, v ?? "ALL")}
              >
                <SelectTrigger className="w-[210px] h-9 text-xs">
                  <SelectValue placeholder={LEVEL_FILTER_LABELS[lvl] ?? `Level ${lvl}`}>
                    {selectedUser
                      ? `L${lvl}: ${selectedUser.name}`
                      : `All ${LEVEL_FILTER_LABELS[lvl] ?? `Level ${lvl}`}`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    All {LEVEL_FILTER_LABELS[lvl] ?? `Level ${lvl}`}
                  </SelectItem>
                  {opts.map((u) => (
                    <SelectItem key={u.id} value={u.id}>
                      {u.name} · {u.roleTitle} ({u.department})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            );
          })}

          <Select
            value={draftScopeFilter}
            onValueChange={(v) => setDraftScopeFilter(v ?? "all")}
          >
            <SelectTrigger className="w-[165px] h-9 text-xs">
              <SelectValue placeholder="View Scope">
                {draftScopeFilter === "assigned_to_me"
                  ? "Assigned To Me"
                  : draftScopeFilter === "assigned_by_me"
                    ? "Assigned By Me"
                    : "All Hierarchy Tasks"}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Hierarchy Tasks</SelectItem>
              <SelectItem value="assigned_to_me">Assigned To Me</SelectItem>
              <SelectItem value="assigned_by_me">Assigned By Me</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={draftStatusFilter}
            onValueChange={(v) => setDraftStatusFilter(v ?? "ALL")}
          >
            <SelectTrigger className="w-[145px] h-9 text-xs">
              <SelectValue placeholder="All Statuses">
                {draftStatusFilter === "ALL" ? "All Statuses" : draftStatusFilter.replace("_", " ")}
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

          <Select
            value={draftPriorityFilter}
            onValueChange={(v) => setDraftPriorityFilter(v ?? "ALL")}
          >
            <SelectTrigger className="w-[140px] h-9 text-xs">
              <SelectValue placeholder="All Priorities">
                {draftPriorityFilter === "ALL" ? "All Priorities" : draftPriorityFilter}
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

          <div className="flex items-center gap-2 ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-9 text-xs"
              onClick={handleResetFilters}
            >
              Reset
            </Button>
            <Button
              type="button"
              size="sm"
              className="h-9 text-xs bg-[#1e2330] hover:bg-[#2a3142] text-white px-4"
              onClick={handleApplyFilters}
            >
              Apply
            </Button>
          </div>
        </div>
      </div>

      {/* Task Table */}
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
          searchPlaceholder="Search task, assignee, or department..."
          isLoading={isLoading}
        />
      </div>

      {/* Create / Assign / Edit Task Dialog */}
      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>
              {editingTask
                ? "Edit Task"
                : taskMode === "SELF"
                  ? "Create Self Task"
                  : "Assign Task to Lower Role"}
            </DialogTitle>
            <DialogDescription>
              {editingTask
                ? "Update task details or assignee."
                : taskMode === "SELF"
                  ? "Create a task assigned directly to yourself."
                  : `Select a strictly lower-level role (L${(actor?.hierarchyLevel ?? 2) + 1}–L7) to assign this task.`}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTask} className="space-y-4">
            {!editingTask && (
              <div className="space-y-1.5">
                <Label>Task Mode</Label>
                <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    disabled={!canAssignTasks}
                    onClick={() => setTaskMode("ASSIGN")}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition ${
                      taskMode === "ASSIGN"
                        ? "bg-[#1e2330] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900 disabled:opacity-40 disabled:cursor-not-allowed"
                    }`}
                  >
                    Assign to Lower Role
                  </button>
                  <button
                    type="button"
                    onClick={() => setTaskMode("SELF")}
                    className={`py-2 px-3 rounded-md text-xs font-semibold transition ${
                      taskMode === "SELF"
                        ? "bg-[#1e2330] text-white shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Self Task
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Priority</Label>
              <Select
                value={taskPriority}
                onValueChange={(v) =>
                  setTaskPriority(v as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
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

            {taskMode === "SELF" ? (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700 flex items-center justify-between">
                <span>
                  Assigned to: <strong className="text-slate-900">{actor?.name ?? "You"}</strong>
                </span>
                {actor && (
                  <Badge variant="outline" className="bg-white text-slate-700 text-[11px]">
                    L{actor.hierarchyLevel} · {actor.roleTitle}
                  </Badge>
                )}
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Assign To (Lower Role Only)</Label>
                <Select value={taskAssigneeId} onValueChange={(v) => setTaskAssigneeId(v ?? "")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select lower-role member">
                      {(() => {
                        const sel = eligibleAssignees.find((u) => u.id === taskAssigneeId);
                        return sel
                          ? `${sel.name} · L${sel.hierarchyLevel} (${sel.roleTitle}) · ${sel.department}`
                          : "Select lower-role member";
                      })()}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {eligibleAssignees.length === 0 ? (
                      <SelectItem value="__none" disabled>
                        No lower-level members available in your scope
                      </SelectItem>
                    ) : (
                      eligibleAssignees.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name} · L{u.hierarchyLevel} ({u.roleTitle}) · {u.department}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Task Title</Label>
              <Input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Complete Q4 client onboarding checklist"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Instructions / Description</Label>
              <textarea
                value={taskDesc}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setTaskDesc(e.target.value)}
                placeholder="Detailed task requirements..."
                rows={3}
                className="flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Due Date &amp; Time</Label>
              <Input
                type="datetime-local"
                value={taskDueAt}
                onChange={(e) => setTaskDueAt(e.target.value)}
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTaskDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  savingTask ||
                  (taskMode === "ASSIGN" && eligibleAssignees.length === 0)
                }
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {savingTask
                  ? "Saving..."
                  : editingTask
                    ? "Save Task"
                    : taskMode === "SELF"
                      ? "Create Self Task"
                      : "Assign Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
