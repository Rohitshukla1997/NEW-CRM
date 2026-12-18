"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  CheckCircle2,
  CheckSquare,
  Circle,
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

interface TodoItem {
  _id: string;
  title: string;
  notes: string;
  category: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "TODO" | "IN_PROGRESS" | "DONE";
  hierarchyLevel: number;
  roleTitle: string;
  department: string;
  dueAt?: string | null;
  createdAt: string;
}

const PRIORITY_STYLES: Record<string, string> = {
  LOW: "bg-slate-100 text-slate-700 border-slate-200",
  MEDIUM: "bg-sky-50 text-sky-700 border-sky-200",
  HIGH: "bg-amber-50 text-amber-700 border-amber-200",
  URGENT: "bg-rose-50 text-rose-700 border-rose-200",
};

const STATUS_STYLES: Record<string, string> = {
  TODO: "bg-slate-100 text-slate-700 border-slate-200",
  IN_PROGRESS: "bg-blue-50 text-blue-700 border-blue-200",
  DONE: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export default function RoleTodoListPage() {
  const queryClient = useQueryClient();

  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");

  // Quick-add state
  const [quickTitle, setQuickTitle] = useState("");
  const [quickCategory, setQuickCategory] = useState("Daily");
  const [quickPriority, setQuickPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [quickDueAt, setQuickDueAt] = useState("");
  const [addingQuick, setAddingQuick] = useState(false);

  // Edit dialog state
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCategory, setEditCategory] = useState("General");
  const [editPriority, setEditPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [editStatus, setEditStatus] = useState<"TODO" | "IN_PROGRESS" | "DONE">("TODO");
  const [editDueAt, setEditDueAt] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-role-todos-table",
    initialPageSize: 10,
  });

  const { data: todosData, isLoading } = useQuery<{
    data: TodoItem[];
    meta: { total: number };
    stats: {
      total: number;
      todo: number;
      inProgress: number;
      done: number;
    };
    roleContext: {
      name: string;
      roleCode: string;
      roleTitle: string;
      hierarchyLevel: number;
      department: string;
    };
  }>({
    queryKey: ["role-todos", apiParams, statusFilter, priorityFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
        priority: priorityFilter,
      });
      const res = await fetch(`/api/v1/tasks/todos?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load to-do list");
      return res.json();
    },
  });

  const stats = todosData?.stats ?? { total: 0, todo: 0, inProgress: 0, done: 0 };
  const roleContext = todosData?.roleContext;

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickTitle.trim()) {
      toast.error("Please enter a to-do title");
      return;
    }
    setAddingQuick(true);
    try {
      const res = await fetch("/api/v1/tasks/todos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: quickTitle.trim(),
          category: quickCategory,
          priority: quickPriority,
          dueAt: quickDueAt ? new Date(quickDueAt).toISOString() : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to add to-do");
        return;
      }
      toast.success("Added to your To-Do list");
      setQuickTitle("");
      setQuickDueAt("");
      await queryClient.invalidateQueries({ queryKey: ["role-todos"] });
    } finally {
      setAddingQuick(false);
    }
  };

  const handleToggleDone = async (item: TodoItem) => {
    const nextStatus = item.status === "DONE" ? "TODO" : "DONE";
    const res = await fetch("/api/v1/tasks/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item._id, status: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update to-do");
      return;
    }
    await queryClient.invalidateQueries({ queryKey: ["role-todos"] });
  };

  const handleStatusChange = async (id: string, status: TodoItem["status"]) => {
    const res = await fetch("/api/v1/tasks/todos", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    toast.success("To-do status updated");
    await queryClient.invalidateQueries({ queryKey: ["role-todos"] });
  };

  const openEdit = (item: TodoItem) => {
    setEditingTodo(item);
    setEditTitle(item.title);
    setEditNotes(item.notes ?? "");
    setEditCategory(item.category || "General");
    setEditPriority(item.priority);
    setEditStatus(item.status);
    setEditDueAt(
      item.dueAt ? new Date(item.dueAt).toISOString().slice(0, 16) : ""
    );
    setEditDialogOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTodo || !editTitle.trim()) return;
    setSavingEdit(true);
    try {
      const res = await fetch("/api/v1/tasks/todos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: editingTodo._id,
          title: editTitle.trim(),
          notes: editNotes.trim(),
          category: editCategory,
          priority: editPriority,
          status: editStatus,
          dueAt: editDueAt ? new Date(editDueAt).toISOString() : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to update to-do");
        return;
      }
      toast.success("To-do updated");
      setEditDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["role-todos"] });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDelete = async (item: TodoItem) => {
    if (!confirm(`Delete "${item.title}"?`)) return;
    const res = await fetch(`/api/v1/tasks/todos?id=${item._id}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Failed to delete to-do");
      return;
    }
    toast.success("To-do deleted");
    await queryClient.invalidateQueries({ queryKey: ["role-todos"] });
  };

  const columns = useMemo<ColumnDef<TodoItem>[]>(
    () => [
      {
        id: "toggle",
        header: "",
        cell: ({ row }) => (
          <button
            type="button"
            onClick={() => handleToggleDone(row.original)}
            className="text-slate-500 hover:text-emerald-600 transition"
            title={
              row.original.status === "DONE" ? "Mark as To-Do" : "Mark as Done"
            }
          >
            {row.original.status === "DONE" ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <Circle className="h-5 w-5" />
            )}
          </button>
        ),
      },
      {
        accessorKey: "title",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="To-Do Item" />
        ),
        cell: ({ row }) => (
          <div className="space-y-0.5 max-w-[340px]">
            <p
              className={`text-sm font-semibold ${
                row.original.status === "DONE"
                  ? "line-through text-slate-400"
                  : "text-slate-900"
              }`}
            >
              {row.original.title}
            </p>
            {row.original.notes && (
              <p className="text-xs text-slate-500 truncate">
                {row.original.notes}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "category",
        header: "Category",
        cell: ({ row }) => (
          <Badge variant="outline" className="text-xs bg-slate-50 text-slate-700">
            {row.original.category || "General"}
          </Badge>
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
            onValueChange={(v) =>
              handleStatusChange(row.original._id, v as TodoItem["status"])
            }
          >
            <SelectTrigger
              className={`h-7 w-[125px] text-xs font-medium ${STATUS_STYLES[row.original.status] ?? ""}`}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="TODO">TO DO</SelectItem>
              <SelectItem value="IN_PROGRESS">IN PROGRESS</SelectItem>
              <SelectItem value="DONE">DONE</SelectItem>
            </SelectContent>
          </Select>
        ),
      },
      {
        accessorKey: "dueAt",
        header: "Due",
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
              <ListTodo className="h-5 w-5 text-[#2874f0]" />
              Role To-Do List
            </h1>
            {roleContext && (
              <Badge
                variant="outline"
                className="bg-slate-900 text-white border-slate-900 text-xs font-medium"
              >
                <ShieldCheck className="h-3 w-3 mr-1" />
                L{roleContext.hierarchyLevel} · {roleContext.roleTitle} ({roleContext.department})
              </Badge>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Module 2: Personal role-scoped checklist for L2–L7 roles to track daily priorities and action items.
          </p>
        </div>

        <Link href="/dashboard/tasks">
          <Button variant="outline" size="sm" className="gap-1.5">
            <CheckSquare className="h-4 w-4 text-[#2874f0]" />
            Back to Task System
          </Button>
        </Link>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">Total To-Dos</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.total}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-600">To Do</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.todo}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-blue-600">In Progress</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.inProgress}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-emerald-600">Done</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{stats.done}</p>
        </div>
      </div>

      {/* Quick Add Bar */}
      <form
        onSubmit={handleQuickAdd}
        className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-5 space-y-1.5">
          <Label className="text-xs">New To-Do Item</Label>
          <Input
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            placeholder="Add a personal checklist item for your role..."
            required
          />
        </div>
        <div className="md:col-span-2 space-y-1.5">
          <Label className="text-xs">Category</Label>
          <Select value={quickCategory} onValueChange={(v) => setQuickCategory(v ?? "Daily")}>
            <SelectTrigger className="h-9 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Daily">Daily</SelectItem>
              <SelectItem value="Follow-up">Follow-up</SelectItem>
              <SelectItem value="Review">Review</SelectItem>
              <SelectItem value="Operations">Operations</SelectItem>
              <SelectItem value="General">General</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="md:col-span-2 space-y-1.5">
          <Label className="text-xs">Priority</Label>
          <Select
            value={quickPriority}
            onValueChange={(v) =>
              setQuickPriority(v as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
            }
          >
            <SelectTrigger className="h-9 text-xs">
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
        <div className="md:col-span-2 space-y-1.5">
          <Label className="text-xs">Due (Optional)</Label>
          <Input
            type="datetime-local"
            value={quickDueAt}
            onChange={(e) => setQuickDueAt(e.target.value)}
            className="h-9 text-xs"
          />
        </div>
        <div className="md:col-span-1">
          <Button
            type="submit"
            disabled={addingQuick}
            className="w-full h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white gap-1"
          >
            <Plus className="h-4 w-4" />
            Add
          </Button>
        </div>
      </form>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3">
        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Statuses</SelectItem>
            <SelectItem value="TODO">To Do</SelectItem>
            <SelectItem value="IN_PROGRESS">In Progress</SelectItem>
            <SelectItem value="DONE">Done</SelectItem>
          </SelectContent>
        </Select>

        <Select value={priorityFilter} onValueChange={(v) => setPriorityFilter(v ?? "ALL")}>
          <SelectTrigger className="w-[150px] h-9 text-xs">
            <SelectValue placeholder="All Priorities" />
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
          data={todosData?.data ?? []}
          pageCount={Math.max(
            1,
            Math.ceil((todosData?.meta?.total ?? 0) / pagination.pageSize)
          )}
          totalCount={todosData?.meta?.total ?? 0}
          pagination={pagination}
          onPaginationChange={setPagination}
          sorting={sorting}
          onSortingChange={setSorting}
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Search to-do items, notes, or category..."
          isLoading={isLoading}
        />
      </div>

      {/* Edit To-Do Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[460px]">
          <DialogHeader>
            <DialogTitle>Edit To-Do Item</DialogTitle>
            <DialogDescription>
              Update your personal role-scoped checklist item.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveEdit} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Title</Label>
              <Input
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Category</Label>
                <Select value={editCategory} onValueChange={(v) => setEditCategory(v ?? "General")}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Daily">Daily</SelectItem>
                    <SelectItem value="Follow-up">Follow-up</SelectItem>
                    <SelectItem value="Review">Review</SelectItem>
                    <SelectItem value="Operations">Operations</SelectItem>
                    <SelectItem value="General">General</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Priority</Label>
                <Select
                  value={editPriority}
                  onValueChange={(v) =>
                    setEditPriority(v as "LOW" | "MEDIUM" | "HIGH" | "URGENT")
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
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Status</Label>
                <Select
                  value={editStatus}
                  onValueChange={(v) =>
                    setEditStatus(v as "TODO" | "IN_PROGRESS" | "DONE")
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="TODO">TO DO</SelectItem>
                    <SelectItem value="IN_PROGRESS">IN PROGRESS</SelectItem>
                    <SelectItem value="DONE">DONE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Due Date</Label>
                <Input
                  type="datetime-local"
                  value={editDueAt}
                  onChange={(e) => setEditDueAt(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Notes</Label>
              <textarea
                value={editNotes}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setEditNotes(e.target.value)}
                rows={3}
                className="flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingEdit}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {savingEdit ? "Saving..." : "Save Changes"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
