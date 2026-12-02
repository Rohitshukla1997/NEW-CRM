"use client";

import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { CheckSquare, Plus, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
  department: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  status: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "OVERDUE" | "CANCELLED";
  assigneeName: string;
  dueAt: string;
}

interface QrCheckpointItem {
  _id: string;
  code: string;
  locationName: string;
}

interface ScanLogItem {
  _id: string;
  checkpointCode: string;
  locationName: string;
  scannedBy: string;
  scannedAt: string;
  notes: string;
}

export default function TasksAndQrPage() {
  const queryClient = useQueryClient();
  const [title, setTitle] = useState("");
  const [assigneeName, setAssigneeName] = useState("");
  const [priority, setPriority] = useState("HIGH");

  const [qrCode, setQrCode] = useState("");
  const [qrLocation, setQrLocation] = useState("");

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-tasks-table",
    initialPageSize: 10,
  });

  const { data: tasksData, isLoading } = useQuery({
    queryKey: ["tasks-list", apiParams],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
      });
      const res = await fetch(`/api/v1/tasks?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load tasks");
      return (await res.json()) as { data: TaskItem[]; meta: { total: number } };
    },
  });

  const { data: qrData } = useQuery({
    queryKey: ["qr-checkpoints"],
    queryFn: async () => {
      const res = await fetch("/api/v1/qr");
      if (!res.ok) throw new Error("Failed to load QR checkpoints");
      return (await res.json()) as {
        data: { checkpoints: QrCheckpointItem[]; scans: ScanLogItem[] };
      };
    },
  });

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title,
        assigneeName,
        priority,
        department: "OPERATIONS",
        dueHours: 24,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create task");
      return;
    }
    toast.success("Task assigned");
    setTitle("");
    setAssigneeName("");
    await queryClient.invalidateQueries({ queryKey: ["tasks-list"] });
  };

  const handleCompleteTask = async (id: string) => {
    const res = await fetch("/api/v1/tasks", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "COMPLETED" }),
    });
    if (!res.ok) {
      toast.error("Failed to update task");
      return;
    }
    toast.success("Task marked completed");
    await queryClient.invalidateQueries({ queryKey: ["tasks-list"] });
  };

  const handleAddCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "checkpoint",
        code: qrCode,
        locationName: qrLocation,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create QR checkpoint");
      return;
    }
    toast.success(`Created QR checkpoint ${qrCode.toUpperCase()}`);
    setQrCode("");
    setQrLocation("");
    await queryClient.invalidateQueries({ queryKey: ["qr-checkpoints"] });
  };

  const handleScanCheckpoint = async (cp: QrCheckpointItem) => {
    const res = await fetch("/api/v1/qr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "scan",
        checkpointCode: cp.code,
        locationName: cp.locationName,
        lat: 19.076,
        lng: 72.8777,
        notes: "Verified via dashboard check-in",
      }),
    });
    if (!res.ok) {
      toast.error("Scan failed");
      return;
    }
    toast.success(`Scanned ${cp.code} (${cp.locationName})`);
    await queryClient.invalidateQueries({ queryKey: ["qr-checkpoints"] });
  };

  const columns = useMemo<ColumnDef<TaskItem>[]>(
    () => [
      {
        accessorKey: "title",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Task" />
        ),
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-slate-900">
            {row.original.title}
          </span>
        ),
      },
      {
        accessorKey: "assigneeName",
        header: "Assignee",
      },
      {
        accessorKey: "priority",
        header: "Priority",
        cell: ({ row }) => (
          <Badge variant="outline" className="text-xs font-semibold">
            {row.original.priority}
          </Badge>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={
              row.original.status === "COMPLETED"
                ? "bg-emerald-50 text-emerald-700"
                : "bg-amber-50 text-amber-700"
            }
          >
            {row.original.status}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: "Action",
        cell: ({ row }) =>
          row.original.status !== "COMPLETED" ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleCompleteTask(row.original._id)}
              className="h-7 text-xs"
            >
              Mark Done
            </Button>
          ) : (
            <span className="text-xs text-slate-400">Done</span>
          ),
      },
    ],
    []
  );

  const checkpoints = qrData?.data?.checkpoints ?? [];
  const scans = qrData?.data?.scans ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <CheckSquare className="h-5 w-5 text-[#2874f0]" />
          Tasks &amp; QR Checkpoints
        </h1>
        <p className="text-sm text-slate-500">
          Assign SLA-tracked tasks and log GPS-verified QR checkpoint scans.
        </p>
      </div>

      {/* Create Task */}
      <form
        onSubmit={handleCreateTask}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Task Title</Label>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Install AIS-140 GPS Unit"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Assignee</Label>
          <Input
            value={assigneeName}
            onChange={(e) => setAssigneeName(e.target.value)}
            placeholder="e.g. Amit Kumar"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Priority</Label>
          <Select value={priority} onValueChange={(v) => v && setPriority(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {["LOW", "MEDIUM", "HIGH", "URGENT"].map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="submit"
          className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Assign Task
        </Button>
      </form>

      <DataTable
        columns={columns}
        data={tasksData?.data ?? []}
        totalCount={tasksData?.meta?.total ?? 0}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search tasks or assignees..."
        isLoading={isLoading}
        ariaLabel="Field tasks table"
      />

      {/* QR Checkpoints & Scan Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <QrCode className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              QR Checkpoints ({checkpoints.length})
            </h2>
          </div>

          <form onSubmit={handleAddCheckpoint} className="grid grid-cols-3 gap-2">
            <Input
              value={qrCode}
              onChange={(e) => setQrCode(e.target.value)}
              placeholder="Code (e.g. GATE-01)"
              required
            />
            <Input
              value={qrLocation}
              onChange={(e) => setQrLocation(e.target.value)}
              placeholder="Location name"
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
            >
              Add QR
            </Button>
          </form>

          <div className="space-y-2">
            {checkpoints.map((cp) => (
              <div
                key={cp._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-mono font-bold text-slate-800">
                    {cp.code}
                  </span>{" "}
                  &middot; {cp.locationName}
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleScanCheckpoint(cp)}
                  className="h-7 text-xs"
                >
                  Log Scan
                </Button>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <h2 className="text-sm font-bold text-slate-900">
            Recent QR Scan Logs ({scans.length})
          </h2>
          <div className="space-y-2">
            {scans.length === 0 ? (
              <p className="text-xs text-slate-500">No scans recorded yet.</p>
            ) : (
              scans.map((s) => (
                <div
                  key={s._id}
                  className="rounded-lg border border-slate-200 px-3 py-2 text-xs flex items-center justify-between"
                >
                  <div>
                    <p className="font-semibold text-slate-900">
                      {s.checkpointCode} &middot; {s.locationName}
                    </p>
                    <p className="text-slate-500">
                      By {s.scannedBy} &middot; {s.notes}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">
                    {new Date(s.scannedAt).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
