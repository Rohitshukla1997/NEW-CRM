"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  Building2,
  FolderKanban,
  FolderPlus,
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

interface ProjectSectionItem {
  _id: string;
  name: string;
  description: string;
  organizationName: string;
  orgUnitId?: string | null;
  department: string;
  ownerId: string;
  ownerName: string;
  ownerHierarchyLevel: number;
  taskCount: number;
  openCount: number;
  completedCount: number;
}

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
      roleTitle: string;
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
  organizationName: string;
  department: string;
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

export default function ProjectSectionsPage() {
  const queryClient = useQueryClient();

  const [selectedSectionId, setSelectedSectionId] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");

  // Create/Edit Project Section Modal
  const [sectionDialogOpen, setSectionDialogOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<ProjectSectionItem | null>(null);
  const [sectionName, setSectionName] = useState("");
  const [sectionDesc, setSectionDesc] = useState("");
  const [selectedOrgGroup, setSelectedOrgGroup] = useState("");
  const [selectedOrgUnitId, setSelectedOrgUnitId] = useState("");
  const [savingSection, setSavingSection] = useState(false);

  // Assign/Edit Task inside Project Section Modal
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [taskSectionId, setTaskSectionId] = useState("");
  const [taskAssigneeId, setTaskAssigneeId] = useState("");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "URGENT">("MEDIUM");
  const [taskDueAt, setTaskDueAt] = useState("");
  const [showAllAssignees, setShowAllAssignees] = useState(false);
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
    storageKey: "novacrm-project-sections-table",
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

  const { data: sectionsData } = useQuery<{ data: ProjectSectionItem[] }>({
    queryKey: ["task-sections"],
    queryFn: async () => {
      const res = await fetch("/api/v1/tasks/sections");
      if (!res.ok) throw new Error("Failed to load project sections");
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
    queryKey: ["project-tasks-list", apiParams, selectedSectionId, statusFilter, priorityFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        projectOnly: "true",
        sectionId: selectedSectionId,
        status: statusFilter,
        priority: priorityFilter,
      });
      const res = await fetch(`/api/v1/tasks?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load project tasks");
      return res.json();
    },
  });

  const actor = ctxData?.data?.actor;
  const canCreateSection = ctxData?.data?.canCreateSection ?? false;
  const canAssignTasks = ctxData?.data?.canAssignTasks ?? false;
  const eligibleAssignees = ctxData?.data?.eligibleAssignees ?? [];
  const orgUnits = ctxData?.data?.orgUnits ?? [];
  const sections = sectionsData?.data ?? [];
  const selectedSection = sections.find((s) => s._id === selectedSectionId) ?? null;

  // Unique Organization Groups
  const orgGroups = useMemo(() => {
    const set = new Set<string>();
    for (const u of orgUnits) {
      if (u.organizationName) set.add(u.organizationName);
    }
    return Array.from(set).sort();
  }, [orgUnits]);

  // Departments inside selectedOrgGroup
  const departmentsInGroup = useMemo(() => {
    if (!selectedOrgGroup) return orgUnits;
    return orgUnits.filter((u) => u.organizationName === selectedOrgGroup);
  }, [orgUnits, selectedOrgGroup]);

  // Eligible assignees filtered by the task's target Project Section org/dept
  const activeTaskSection = sections.find((s) => s._id === taskSectionId) ?? null;
  const filteredAssignees = useMemo(() => {
    if (showAllAssignees || !activeTaskSection) return eligibleAssignees;
    const matched = eligibleAssignees.filter((u) => {
      const orgMatch =
        !activeTaskSection.organizationName ||
        u.orgUnitName.toLowerCase() === activeTaskSection.organizationName.toLowerCase();
      const deptMatch =
        !activeTaskSection.department ||
        (activeTaskSection.orgUnitId && u.orgUnitId === String(activeTaskSection.orgUnitId)) ||
        u.department.toLowerCase() === activeTaskSection.department.toLowerCase() ||
        u.orgUnitName.toLowerCase() === activeTaskSection.department.toLowerCase();
      return orgMatch && deptMatch;
    });
    return matched;
  }, [eligibleAssignees, activeTaskSection, showAllAssignees]);

  const stats = tasksData?.stats ?? {
    total: 0,
    pending: 0,
    inProgress: 0,
    completed: 0,
    overdue: 0,
  };

  const openCreateSection = () => {
    setEditingSection(null);
    setSectionName("");
    setSectionDesc("");
    setSelectedOrgGroup(orgGroups[0] ?? "");
    setSelectedOrgUnitId("");
    setSectionDialogOpen(true);
  };

  const openEditSection = (sec: ProjectSectionItem) => {
    setEditingSection(sec);
    setSectionName(sec.name);
    setSectionDesc(sec.description ?? "");
    setSelectedOrgGroup(sec.organizationName ?? "");
    setSelectedOrgUnitId(sec.orgUnitId ? String(sec.orgUnitId) : "");
    setSectionDialogOpen(true);
  };

  const handleSaveSection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sectionName.trim()) {
      toast.error("Project section name is required");
      return;
    }
    setSavingSection(true);
    try {
      const chosenUnit = orgUnits.find((u) => u.id === selectedOrgUnitId);
      const res = await fetch("/api/v1/tasks/sections", {
        method: editingSection ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          editingSection
            ? {
                id: editingSection._id,
                name: sectionName.trim(),
                description: sectionDesc.trim(),
              }
            : {
                name: sectionName.trim(),
                description: sectionDesc.trim(),
                organizationName: selectedOrgGroup || chosenUnit?.organizationName || "",
                orgUnitId: selectedOrgUnitId || null,
                department: chosenUnit?.name || actor?.department || "OPERATIONS",
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save project section");
        return;
      }
      toast.success(editingSection ? "Project section updated" : "Project section created");
      setSectionDialogOpen(false);
      if (!editingSection && json.data?._id) {
        setSelectedSectionId(json.data._id);
      }
      await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
      await queryClient.invalidateQueries({ queryKey: ["project-tasks-list"] });
    } finally {
      setSavingSection(false);
    }
  };

  const handleDeleteSection = async (sec: ProjectSectionItem) => {
    if (!confirm(`Delete project section "${sec.name}"?`)) return;
    const res = await fetch(`/api/v1/tasks/sections?id=${sec._id}`, {
      method: "DELETE",
    });
    const json = await res.json();
    if (!res.ok) {
      toast.error(json.error ?? "Failed to delete project section");
      return;
    }
    toast.success("Project section deleted");
    if (selectedSectionId === sec._id) setSelectedSectionId("ALL");
    await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
  };

  const openAssignProjectTask = (preselectedSecId?: string) => {
    const secId =
      preselectedSecId ||
      (selectedSectionId !== "ALL" ? selectedSectionId : (sections[0]?._id ?? ""));
    setEditingTask(null);
    setTaskSectionId(secId);
    setShowAllAssignees(false);
    setTaskAssigneeId("");
    setTaskTitle("");
    setTaskDesc("");
    setTaskPriority("MEDIUM");
    setDueAtDefault();
    setTaskDialogOpen(true);
  };

  const setDueAtDefault = () => {
    setTaskDueAt(new Date(Date.now() + 48 * 3600 * 1000).toISOString().slice(0, 16));
  };

  const openEditTask = (task: TaskItem) => {
    setEditingTask(task);
    setTaskSectionId(task.sectionId ?? "");
    setShowAllAssignees(true);
    setTaskAssigneeId(task.assigneeId ?? "");
    setTaskTitle(task.title);
    setTaskDesc(task.description ?? "");
    setTaskPriority(task.priority);
    setTaskDueAt(task.dueAt ? new Date(task.dueAt).toISOString().slice(0, 16) : "");
    setTaskDialogOpen(true);
  };

  const handleSaveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskSectionId) {
      toast.error("Please select a project section");
      return;
    }
    if (!taskAssigneeId) {
      toast.error("Please select an assignee");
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
                sectionId: taskSectionId,
                assigneeId: taskAssigneeId,
                title: taskTitle.trim(),
                description: taskDesc.trim(),
                priority: taskPriority,
                dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : undefined,
              }
            : {
                taskMode: "ASSIGN",
                sectionId: taskSectionId,
                assigneeId: taskAssigneeId,
                title: taskTitle.trim(),
                description: taskDesc.trim(),
                priority: taskPriority,
                dueAt: taskDueAt ? new Date(taskDueAt).toISOString() : undefined,
                dueHours: 48,
              }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        toast.error(json.error ?? "Failed to save project task");
        return;
      }
      toast.success(editingTask ? "Project task updated" : "Task assigned to project section");
      setTaskDialogOpen(false);
      await queryClient.invalidateQueries({ queryKey: ["project-tasks-list"] });
      await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
    } finally {
      setSavingTask(false);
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
    await queryClient.invalidateQueries({ queryKey: ["project-tasks-list"] });
    await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
  };

  const handleDeleteTask = async (task: TaskItem) => {
    if (!confirm(`Delete task "${task.title}"?`)) return;
    const res = await fetch(`/api/v1/tasks?id=${task._id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete task");
      return;
    }
    toast.success("Task deleted");
    await queryClient.invalidateQueries({ queryKey: ["project-tasks-list"] });
    await queryClient.invalidateQueries({ queryKey: ["task-sections"] });
  };

  const columns = useMemo<ColumnDef<TaskItem>[]>(
    () => [
      {
        accessorKey: "title",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Project Task" />
        ),
        cell: ({ row }) => (
          <div className="space-y-1 max-w-[280px]">
            <p className="text-sm font-semibold text-slate-900 truncate">
              {row.original.title}
            </p>
            <div className="flex items-center gap-1.5 flex-wrap">
              <Badge
                variant="outline"
                className="text-[11px] bg-blue-50 text-blue-700 border-blue-200"
              >
                {row.original.sectionName || "Project"}
              </Badge>
              {row.original.organizationName && (
                <span className="text-[11px] text-slate-500">
                  {row.original.organizationName}
                </span>
              )}
              {row.original.department && (
                <span className="text-[11px] text-slate-500">
                  · {row.original.department}
                </span>
              )}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "assigneeName",
        header: "Assigned To",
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
                    title="Edit"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50"
                    onClick={() => handleDeleteTask(row.original)}
                    title="Delete"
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
              <FolderKanban className="h-5 w-5 text-[#2874f0]" />
              Project Sections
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
            Create project-wise sections scoped to an Organization Group &amp; Department, and assign/manage project tasks.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {canCreateSection && (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={openCreateSection}
            >
              <FolderPlus className="h-4 w-4" />
              Create Project Section
            </Button>
          )}
          {canAssignTasks && (
            <Button
              size="sm"
              className="gap-1.5 bg-[#1e2330] hover:bg-[#2a3142] text-white"
              onClick={() => openAssignProjectTask()}
              disabled={sections.length === 0}
            >
              <Plus className="h-4 w-4" />
              Assign Project Task
            </Button>
          )}
        </div>
      </div>

      {/* Project Section Cards */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">
            Project-Wise Sections ({sections.length})
          </h2>
          {selectedSectionId !== "ALL" && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs"
              onClick={() => setSelectedSectionId("ALL")}
            >
              Show All Projects
            </Button>
          )}
        </div>

        {sections.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center">
            <FolderKanban className="h-8 w-8 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-slate-800">
              No project sections created yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Create a project section linked to an Organization Group and Department to start assigning project tasks.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {sections.map((sec) => {
              const active = selectedSectionId === sec._id;
              const canEditSec =
                actor &&
                (actor.hierarchyLevel <= 2 || sec.ownerId === actor.id);
              return (
                <div
                  key={sec._id}
                  onClick={() =>
                    setSelectedSectionId(active ? "ALL" : sec._id)
                  }
                  className={`cursor-pointer rounded-xl border p-4 transition ${
                    active
                      ? "border-[#1e2330] bg-slate-900 text-white shadow-sm"
                      : "border-slate-200 bg-white hover:border-slate-300"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{sec.name}</p>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {sec.organizationName && (
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              active
                                ? "border-white/30 text-white bg-white/10"
                                : "bg-slate-50 text-slate-700"
                            }`}
                          >
                            <Building2 className="h-2.5 w-2.5 mr-1" />
                            {sec.organizationName}
                          </Badge>
                        )}
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            active
                              ? "border-white/30 text-white bg-white/10"
                              : "bg-blue-50 text-blue-700 border-blue-200"
                          }`}
                        >
                          {sec.department}
                        </Badge>
                      </div>
                    </div>

                    {canEditSec && (
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => openEditSection(sec)}
                          className={`p-1 rounded ${
                            active
                              ? "text-white/80 hover:text-white hover:bg-white/10"
                              : "text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                          }`}
                          title="Edit Project Section"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSection(sec)}
                          className={`p-1 rounded ${
                            active
                              ? "text-rose-200 hover:text-white hover:bg-rose-500/30"
                              : "text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          }`}
                          title="Delete Project Section"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {sec.description && (
                    <p
                      className={`text-xs mt-2 line-clamp-2 ${
                        active ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {sec.description}
                    </p>
                  )}

                  <div className="flex items-center justify-between mt-3 pt-2.5 border-t border-current/10 text-xs">
                    <span>
                      {sec.completedCount ?? 0}/{sec.taskCount} completed
                    </span>
                    {canAssignTasks && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openAssignProjectTask(sec._id);
                        }}
                        className={`font-medium underline-offset-2 hover:underline ${
                          active ? "text-sky-300" : "text-[#2874f0]"
                        }`}
                      >
                        + Assign Task
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs font-medium text-slate-500">
            {selectedSection ? `${selectedSection.name} Tasks` : "Total Project Tasks"}
          </p>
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
        <Select
          value={selectedSectionId}
          onValueChange={(v) => setSelectedSectionId(v ?? "ALL")}
        >
          <SelectTrigger className="w-[210px] h-9 text-xs">
            <SelectValue placeholder="All Project Sections">
              {selectedSection ? selectedSection.name : "All Project Sections"}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL">All Project Sections</SelectItem>
            {sections.map((s) => (
              <SelectItem key={s._id} value={s._id}>
                {s.name} ({s.department})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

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
          searchPlaceholder="Search project tasks, assignee, or department..."
          isLoading={isLoading}
        />
      </div>

      {/* Create / Edit Project Section Dialog */}
      <Dialog open={sectionDialogOpen} onOpenChange={setSectionDialogOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>
              {editingSection ? "Edit Project Section" : "Create Project Section"}
            </DialogTitle>
            <DialogDescription>
              Scope a project section to an Organization Group and Department so you can assign tasks to its team members.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveSection} className="space-y-4">
            <div className="space-y-1.5">
              <Label>Project Section Name</Label>
              <Input
                value={sectionName}
                onChange={(e) => setSectionName(e.target.value)}
                placeholder="e.g. CRM Phase 2 Rollout, Mumbai West Launch"
                required
              />
            </div>

            {!editingSection && orgUnits.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Organization Group</Label>
                  <Select
                    value={selectedOrgGroup}
                    onValueChange={(v) => {
                      setSelectedOrgGroup(v ?? "");
                      setSelectedOrgUnitId("");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Organization">
                        {selectedOrgGroup || "Select Organization"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {orgGroups.map((org) => (
                        <SelectItem key={org} value={org}>
                          {org}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Department</Label>
                  <Select
                    value={selectedOrgUnitId}
                    onValueChange={(v) => setSelectedOrgUnitId(v ?? "")}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select Department">
                        {departmentsInGroup.find((d) => d.id === selectedOrgUnitId)?.name ??
                          "Select Department"}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {departmentsInGroup.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Description</Label>
              <textarea
                value={sectionDesc}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setSectionDesc(e.target.value)}
                placeholder="Project scope, milestones, or deliverables..."
                rows={3}
                className="flex min-h-[76px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              />
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setSectionDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={savingSection}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {savingSection
                  ? "Saving..."
                  : editingSection
                    ? "Save Changes"
                    : "Create Project Section"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign / Edit Task inside Project Section Dialog */}
      <Dialog open={taskDialogOpen} onOpenChange={setTaskDialogOpen}>
        <DialogContent className="sm:max-w-[540px]">
          <DialogHeader>
            <DialogTitle>
              {editingTask ? "Edit Project Task" : "Assign Task in Project Section"}
            </DialogTitle>
            <DialogDescription>
              Assign a task to users in the selected project&apos;s Organization Group &amp; Department.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTask} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Project Section</Label>
                <Select
                  value={taskSectionId}
                  onValueChange={(v) => {
                    setTaskSectionId(v ?? "");
                    setTaskAssigneeId("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select project section">
                      {activeTaskSection ? activeTaskSection.name : "Select project section"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {sections.map((s) => (
                      <SelectItem key={s._id} value={s._id}>
                        {s.name} ({s.department})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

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
            </div>

            {activeTaskSection && (
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 flex items-center justify-between gap-2 flex-wrap">
                <span>
                  Scope:{" "}
                  <strong className="text-slate-900">
                    {activeTaskSection.organizationName || "All Orgs"} —{" "}
                    {activeTaskSection.department}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => setShowAllAssignees((p) => !p)}
                  className="text-[#2874f0] font-medium hover:underline"
                >
                  {showAllAssignees ? "Filter by Project Dept" : "Show All Eligible Roles"}
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <Label>Assign To (Project Team Member)</Label>
              <Select
                value={taskAssigneeId}
                onValueChange={(v) => setTaskAssigneeId(v ?? "")}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select team member">
                    {(() => {
                      const sel = filteredAssignees.find((u) => u.id === taskAssigneeId);
                      return sel
                        ? `${sel.name} · L${sel.hierarchyLevel} (${sel.roleTitle}) · ${sel.department}`
                        : "Select team member";
                    })()}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {filteredAssignees.length === 0 ? (
                    <SelectItem value="__none" disabled>
                      No users in this Org/Department (click &quot;Show All Eligible Roles&quot;)
                    </SelectItem>
                  ) : (
                    filteredAssignees.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} · L{u.hierarchyLevel} ({u.roleTitle}) · {u.department}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Task Title</Label>
              <Input
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="e.g. Deploy staging API & verify QA"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label>Instructions / Description</Label>
              <textarea
                value={taskDesc}
                onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setTaskDesc(e.target.value)}
                placeholder="Project task details..."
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
                disabled={savingTask || !taskSectionId || !taskAssigneeId}
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
              >
                {savingTask
                  ? "Saving..."
                  : editingTask
                    ? "Save Changes"
                    : "Assign Project Task"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
