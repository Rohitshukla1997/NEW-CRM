"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  BarChart3,
  CalendarCheck2,
  Camera,
  Check,
  Clock,
  Eye,
  FileSpreadsheet,
  Lock,
  LogOut,
  MapPin,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";
import type { SessionUser } from "@/types/auth.types";

interface AttendanceRow {
  _id: string;
  employeeProfileId: string;
  userId: string;
  employeeId: string;
  fullName: string;
  organizationName?: string;
  attendanceDate: string;
  scheduledCheckIn: string;
  scheduledCheckOut: string;
  actualCheckIn: string;
  actualCheckOut: string;
  totalWorkingMinutes: number;
  lateMinutes: number;
  overtimeMinutes: number;
  status: string;
  source: string;
  isLocked: boolean;
  profileImgUrl?: string;
  locationAddress?: string;
  startLat?: number | null;
  startLong?: number | null;
}

interface CorrectionRow {
  _id: string;
  employeeId: string;
  fullName: string;
  attendanceDate: string;
  requestedStatus: string;
  requestedCheckIn: string;
  requestedCheckOut: string;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requestedBy: string;
  reviewComment?: string;
  createdAt: string;
}

interface EmployeeOption {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  designation: string;
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

const ATTENDANCE_STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "PRESENT", label: "Present" },
  { value: "ABSENT", label: "Absent" },
  { value: "HALF_DAY", label: "Half Day" },
  { value: "LATE", label: "Late" },
  { value: "WFH", label: "Work From Home" },
  { value: "ON_LEAVE", label: "On Leave" },
  { value: "WEEKLY_OFF", label: "Weekly Off" },
  { value: "HOLIDAY", label: "Holiday" },
];

const STATUS_BADGE: Record<string, string> = {
  PRESENT: "border-emerald-200 bg-emerald-50 text-emerald-700",
  WFH: "border-sky-200 bg-sky-50 text-sky-700",
  LATE: "border-amber-200 bg-amber-50 text-amber-700",
  HALF_DAY: "border-orange-200 bg-orange-50 text-orange-700",
  ABSENT: "border-rose-200 bg-rose-50 text-rose-700",
  ON_LEAVE: "border-indigo-200 bg-indigo-50 text-indigo-700",
  HOLIDAY: "border-slate-200 bg-slate-100 text-slate-700",
  WEEKLY_OFF: "border-slate-200 bg-slate-100 text-slate-600",
};

function formatMinutes(mins: number) {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

export default function AttendanceManagementPage() {
  const queryClient = useQueryClient();
  const noopFetchNext = () => {};

  const [activeTab, setActiveTab] = useState<"logs" | "corrections" | "tracker">("logs");
  const [trackerMonth, setTrackerMonth] = useState(() =>
    new Date().toISOString().slice(0, 7)
  );
  const [dailyLogTarget, setDailyLogTarget] = useState<string | null>(null);
  const [dateFilter, setDateFilter] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [orgFilter, setOrgFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");

  const [statusSearch, setStatusSearch] = useState("");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const [empSearch, setEmpSearch] = useState("");

  // Modals
  const [isMarkOpen, setIsMarkOpen] = useState(false);
  const [isBulkOpen, setIsBulkOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isCorrectionOpen, setIsCorrectionOpen] = useState(false);
  const [previewSelfie, setPreviewSelfie] = useState<{
    name: string;
    url: string;
    address?: string;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Single Mark form
  const [mEmpId, setMEmpId] = useState("");
  const [mDate, setMDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [mStatus, setMStatus] = useState("PRESENT");
  const [mIn, setMIn] = useState("09:30");
  const [mOut, setMOut] = useState("18:30");
  const [mReason, setMReason] = useState("Manual daily attendance");

  // Bulk Mark form
  const [bSelectedIds, setBSelectedIds] = useState<string[]>([]);
  const [bDate, setBDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [bStatus, setBStatus] = useState("PRESENT");
  const [bIn, setBIn] = useState("09:30");
  const [bOut, setBOut] = useState("18:30");
  const [bReason, setBReason] = useState("Bulk team attendance");

  // CSV Import form
  const [csvText, setCsvText] = useState(
    "EMP-1001,2026-12-09,PRESENT,09:30,18:30,Office check-in"
  );

  // Correction Request form
  const [cEmpId, setCEmpId] = useState("");
  const [cDate, setCDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cStatus, setCStatus] = useState("PRESENT");
  const [cIn, setCIn] = useState("09:30");
  const [cOut, setCOut] = useState("18:30");
  const [cReason, setCReason] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const actor = meData?.user;
  const canMark = (actor?.hierarchyLevel ?? 7) <= 6;

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
  });

  const { data: empRes } = useQuery<{ employees: EmployeeOption[] }>({
    queryKey: ["hrms-employees-options"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/employees?limit=100");
      if (!res.ok) return { employees: [] };
      return res.json();
    },
  });

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "hrms_attendance_table",
    initialPageSize: 10,
    initialSorting: [{ id: "attendanceDate", desc: true }],
  });

  const { data: attData, isLoading: attLoading } = useQuery<{
    records: AttendanceRow[];
    total: number;
    pageCount: number;
    summary: Record<string, number>;
  }>({
    queryKey: [
      "hrms-attendance",
      apiParams,
      dateFilter,
      statusFilter,
      orgFilter,
      deptFilter,
    ],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        status: statusFilter,
        organizationName: orgFilter,
        orgUnitId: deptFilter,
      });
      if (dateFilter) qs.set("date", dateFilter);
      if (apiParams.sort) qs.set("sort", apiParams.sort);
      if (apiParams.order) qs.set("order", apiParams.order);

      const res = await fetch(`/api/v1/hrms/attendance?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load attendance");
      return res.json();
    },
  });

  const { data: corrData, isLoading: corrLoading } = useQuery<{
    corrections: CorrectionRow[];
    total: number;
  }>({
    queryKey: ["hrms-attendance-corrections"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/attendance/corrections?limit=50");
      if (!res.ok) return { corrections: [], total: 0 };
      return res.json();
    },
  });

  const { data: trackerData, isLoading: trackerLoading } = useQuery<{
    month: string;
    trackers: {
      _id: string;
      employeeProfileId: string;
      employeeId: string;
      fullName: string;
      totalWorkingDays: number;
      presentDays: number;
      lateDays: number;
      halfDays: number;
      absentDays: number;
      leaveDays: number;
      totalWorkedMinutes: number;
      overtimeMinutes: number;
      status: "DRAFT" | "FINALIZED" | "LOCKED";
    }[];
  }>({
    queryKey: ["hrms-attendance-trackers", trackerMonth],
    enabled: activeTab === "tracker",
    queryFn: async () => {
      const res = await fetch(
        `/api/v1/hrms/attendance/tracker?month=${encodeURIComponent(trackerMonth)}`
      );
      if (!res.ok) return { month: trackerMonth, trackers: [] };
      return res.json();
    },
  });

  const { data: dailyLogData, isLoading: dailyLogLoading } = useQuery<{
    employee: { employeeId: string; fullName: string; designation: string };
    policy: {
      name: string;
      policyType: string;
      checkInTime: string;
      checkOutTime: string;
      requiredDailyHours: number;
    } | null;
    summary: {
      presentDays: number;
      totalWorkedMinutes: number;
      totalOvertimeMinutes: number;
      targetDailyMinutes: number;
    };
    logs: {
      _id: string;
      attendanceDate: string;
      status: string;
      actualCheckIn: string;
      actualCheckOut: string;
      checkoutType: string;
      locationAddress: string;
      totalWorkingMinutes: number;
      overtimeMinutes: number;
      deltaMinutes: number;
    }[];
  }>({
    queryKey: ["hrms-daily-log", dailyLogTarget, trackerMonth],
    enabled: !!dailyLogTarget,
    queryFn: async () => {
      const res = await fetch(
        `/api/v1/hrms/attendance/tracker?employeeProfileId=${encodeURIComponent(
          dailyLogTarget!
        )}&month=${encodeURIComponent(trackerMonth)}`
      );
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const handleTransitionTracker = async (
    trackerId: string,
    action: "FINALIZE" | "LOCK"
  ) => {
    try {
      const res = await fetch("/api/v1/hrms/attendance/tracker", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackerId, action }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(
        action === "FINALIZE"
          ? "Attendance finalized & verified"
          : "Month locked for payroll"
      );
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-trackers"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  };

  const handleAutoCheckout = async () => {
    try {
      const res = await fetch("/api/v1/hrms/attendance/auto-checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: dateFilter }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(`Auto-checkout closed ${body.closedCount} open records`);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Auto-checkout failed");
    }
  };

  const orgOptions = useMemo(() => {
    const names = Array.from(
      new Set(
        (orgRes?.units ?? [])
          .map((u) => u.organizationName?.trim() || "")
          .filter(Boolean)
      )
    ).sort();
    const list = [
      { value: "ALL", label: "All Organisations" },
      ...names.map((n) => ({ value: n, label: n })),
    ];
    return orgSearch
      ? list.filter((o) => o.label.toLowerCase().includes(orgSearch.toLowerCase()))
      : list;
  }, [orgRes, orgSearch]);

  const deptOptions = useMemo(() => {
    const units = (orgRes?.units ?? []).filter((u) =>
      orgFilter === "ALL" ? true : (u.organizationName || "") === orgFilter
    );
    const list = [
      { value: "ALL", label: "All Departments" },
      ...units.map((u) => ({ value: u._id, label: u.name })),
    ];
    return deptSearch
      ? list.filter((d) => d.label.toLowerCase().includes(deptSearch.toLowerCase()))
      : list;
  }, [orgRes, orgFilter, deptSearch]);

  const filteredStatusOptions = useMemo(
    () =>
      statusSearch
        ? ATTENDANCE_STATUS_OPTIONS.filter((s) =>
            s.label.toLowerCase().includes(statusSearch.toLowerCase())
          )
        : ATTENDANCE_STATUS_OPTIONS,
    [statusSearch]
  );

  const employeeOptions = useMemo(() => {
    const list = (empRes?.employees ?? [])
      .filter((e) => e.userId !== actor?.id)
      .map((e) => ({
        value: e._id,
        label: `${e.fullName} (${e.employeeId} · ${e.designation})`,
      }));
    return empSearch
      ? list.filter((e) => e.label.toLowerCase().includes(empSearch.toLowerCase()))
      : list;
  }, [empRes, actor?.id, empSearch]);

  const handleMarkAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mEmpId) {
      toast.error("Please select an employee");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileId: mEmpId,
          attendanceDate: mDate,
          status: mStatus,
          actualCheckIn: mIn,
          actualCheckOut: mOut,
          correctionReason: mReason,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to mark attendance");
      toast.success("Attendance recorded");
      setIsMarkOpen(false);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bSelectedIds.length === 0) {
      toast.error("Select at least one employee");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileIds: bSelectedIds,
          attendanceDate: bDate,
          status: bStatus,
          actualCheckIn: bIn,
          actualCheckOut: bOut,
          reason: bReason,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Bulk mark failed");
      const okCount = (body.results ?? []).filter((r: { ok: boolean }) => r.ok).length;
      toast.success(`Marked ${okCount} of ${bSelectedIds.length} employees`);
      setIsBulkOpen(false);
      setBSelectedIds([]);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Bulk mark failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const lines = csvText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !l.toLowerCase().startsWith("employeeid,"));

      const rows = lines.map((line) => {
        const [employeeId, attendanceDate, status, actualCheckIn, actualCheckOut, reason] =
          line.split(",").map((c) => c?.trim() ?? "");
        return {
          employeeId,
          attendanceDate,
          status: (status || "PRESENT").toUpperCase(),
          actualCheckIn,
          actualCheckOut,
          reason: reason || "CSV import",
        };
      });

      const res = await fetch("/api/v1/hrms/attendance/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rows }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Import failed");
      toast.success(`Imported ${body.succeeded} rows (${body.failed} failed)`);
      setIsImportOpen(false);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/attendance/corrections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileId: cEmpId || undefined,
          attendanceDate: cDate,
          requestedStatus: cStatus,
          requestedCheckIn: cIn,
          requestedCheckOut: cOut,
          reason: cReason,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to submit correction");
      toast.success("Correction request submitted");
      setIsCorrectionOpen(false);
      setCReason("");
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-corrections"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Submission failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReviewCorrection = async (
    id: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    try {
      const res = await fetch(`/api/v1/hrms/attendance/corrections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          reviewComment: decision === "APPROVED" ? "Approved by manager" : "Rejected",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Review failed");
      toast.success(`Correction ${decision.toLowerCase()}`);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance-corrections"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action blocked");
    }
  };

  const handleToggleStatus = async (row: AttendanceRow) => {
    const nextStatus = row.status === "ABSENT" ? "PRESENT" : "ABSENT";
    try {
      const res = await fetch(`/api/v1/hrms/attendance/${row._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          reason: `Inline status toggle (${row.status} -> ${nextStatus})`,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Toggle failed");
      toast.success(`${row.fullName} updated to ${nextStatus}`);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action blocked");
    }
  };

  const handleRecordCheckout = async (row: AttendanceRow) => {
    const nowTime = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date());
    try {
      const res = await fetch(`/api/v1/hrms/attendance/${row._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          actualCheckOut: nowTime,
          reason: "Recorded check-out",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Check-out failed");
      toast.success(`Check-out recorded at ${nowTime} IST`);
      queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Check-out failed");
    }
  };

  const columns = useMemo<ColumnDef<AttendanceRow>[]>(
    () => [
      {
        accessorKey: "employeeId",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Employee" />
        ),
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-sm text-slate-900">
                {row.original.fullName}
              </span>
              <span className="font-mono text-[11px] text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                {row.original.employeeId}
              </span>
              {row.original.isLocked && (
                <Lock className="h-3 w-3 text-slate-400" />
              )}
            </div>
            <p className="text-xs text-slate-500">
              {row.original.organizationName || "—"}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "attendanceDate",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Date" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-700">
            {row.original.attendanceDate}
          </span>
        ),
      },
      {
        id: "punches",
        header: "Check-In / Out",
        cell: ({ row }) => (
          <div className="text-xs font-mono text-slate-700">
            <span>{row.original.actualCheckIn || "—"}</span>
            <span className="text-slate-400 mx-1">→</span>
            <span>{row.original.actualCheckOut || "—"}</span>
          </div>
        ),
      },
      {
        accessorKey: "totalWorkingMinutes",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Work / Late / OT" />
        ),
        cell: ({ row }) => (
          <div className="text-xs space-y-0.5">
            <span className="font-mono font-medium text-slate-800 block">
              {formatMinutes(row.original.totalWorkingMinutes ?? 0)}
            </span>
            <span className="text-[11px] text-slate-500">
              Late: {row.original.lateMinutes}m · OT: {row.original.overtimeMinutes}m
            </span>
          </div>
        ),
      },
      {
        accessorKey: "status",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Status" />
        ),
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Badge
              variant="outline"
              className={`text-[10px] font-semibold ${
                STATUS_BADGE[row.original.status] ?? STATUS_BADGE.PRESENT
              }`}
            >
              {row.original.status}
            </Badge>
            <span className="text-[10px] text-slate-400">
              {row.original.source}
            </span>
          </div>
        ),
      },
      {
        id: "selfieGps",
        header: "Selfie & Location",
        cell: ({ row }) => (
          <div className="flex items-center gap-2 max-w-[200px]">
            {row.original.profileImgUrl ? (
              <button
                type="button"
                onClick={() =>
                  setPreviewSelfie({
                    name: row.original.fullName,
                    url: row.original.profileImgUrl!,
                    address: row.original.locationAddress,
                  })
                }
                className="h-8 w-8 rounded-md overflow-hidden border border-slate-200 shrink-0"
                title="View selfie"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={row.original.profileImgUrl}
                  alt={row.original.fullName}
                  className="h-full w-full object-cover"
                />
              </button>
            ) : (
              <span className="text-[11px] text-slate-400 shrink-0">
                <Camera className="h-3.5 w-3.5 inline mr-0.5 opacity-40" />
                —
              </span>
            )}
            {row.original.locationAddress && (
              <span
                className="text-[11px] text-slate-500 truncate"
                title={row.original.locationAddress}
              >
                <MapPin className="h-3 w-3 inline mr-0.5 text-slate-400" />
                {row.original.locationAddress}
              </span>
            )}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => {
          const r = row.original;
          const isSelf = r.userId === actor?.id;
          if (r.isLocked) {
            return (
              <div className="text-center text-[10px] text-slate-400">
                Locked
              </div>
            );
          }
          return (
            <div className="flex items-center justify-center gap-1.5">
              {canMark && !isSelf && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => handleToggleStatus(r)}
                  title="Toggle Present / Absent"
                >
                  <RefreshCw className="h-3 w-3 mr-1" />
                  {r.status === "ABSENT" ? "Set Present" : "Set Absent"}
                </Button>
              )}
              {!r.actualCheckOut && r.status !== "ABSENT" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => handleRecordCheckout(r)}
                  title="Record Check-Out"
                >
                  <LogOut className="h-3 w-3 mr-1" />
                  Out
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [actor?.id, canMark]
  );

  const pendingCount = (corrData?.corrections ?? []).filter(
    (c) => c.status === "PENDING"
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarCheck2 className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Attendance Management
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Daily & monthly attendance tracking, bulk marking, CSV import, and maker-checker correction approvals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/hrms/attendance/manual">
            <Button variant="outline" size="sm" className="h-9">
              <UserCheck className="h-3.5 w-3.5 mr-1.5" />
              Manual Attendance
            </Button>
          </Link>
          <Link href="/dashboard/hrms/attendance/policies">
            <Button variant="outline" size="sm" className="h-9">
              Attendance Policies
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={() => setIsCorrectionOpen(true)}
          >
            <Clock className="h-3.5 w-3.5 mr-1.5" />
            Request Correction
          </Button>
          {canMark && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => setIsImportOpen(true)}
              >
                <FileSpreadsheet className="h-3.5 w-3.5 mr-1.5" />
                CSV Import
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={() => setIsBulkOpen(true)}
              >
                <Users className="h-3.5 w-3.5 mr-1.5" />
                Bulk Mark
              </Button>
              <Button
                size="sm"
                className="h-9 bg-slate-900 hover:bg-slate-800 text-white"
                onClick={() => setIsMarkOpen(true)}
              >
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                Mark Attendance
              </Button>
            </>
          )}
          {(actor?.hierarchyLevel ?? 7) <= 4 && (
            <Button
              variant="outline"
              size="sm"
              className="h-9"
              onClick={handleAutoCheckout}
            >
              Auto-Checkout
            </Button>
          )}
          <Link href="/dashboard/hrms/attendance/reports">
            <Button variant="outline" size="sm" className="h-9">
              <BarChart3 className="h-3.5 w-3.5 mr-1.5" />
              Reports
            </Button>
          </Link>
        </div>
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-[11px] text-slate-500">Present</span>
          <p className="text-lg font-bold text-slate-900">
            {attData?.summary?.PRESENT ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-[11px] text-slate-500">Late</span>
          <p className="text-lg font-bold text-slate-900">
            {attData?.summary?.LATE ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-[11px] text-slate-500">Absent</span>
          <p className="text-lg font-bold text-slate-900">
            {attData?.summary?.ABSENT ?? 0}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-[11px] text-slate-500">WFH / Leave</span>
          <p className="text-lg font-bold text-slate-900">
            {(attData?.summary?.WFH ?? 0) + (attData?.summary?.ON_LEAVE ?? 0)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="text-[11px] text-slate-500">Pending Corrections</span>
          <p className="text-lg font-bold text-slate-900">{pendingCount}</p>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <Button
          type="button"
          variant={activeTab === "logs" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("logs")}
          className={
            activeTab === "logs" ? "bg-slate-900 text-white" : "text-slate-600"
          }
        >
          Attendance Register
        </Button>
        <Button
          type="button"
          variant={activeTab === "corrections" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("corrections")}
          className={
            activeTab === "corrections"
              ? "bg-slate-900 text-white"
              : "text-slate-600"
          }
        >
          Correction Requests ({pendingCount} pending)
        </Button>
        <Button
          type="button"
          variant={activeTab === "tracker" ? "default" : "ghost"}
          size="sm"
          onClick={() => setActiveTab("tracker")}
          className={
            activeTab === "tracker"
              ? "bg-slate-900 text-white"
              : "text-slate-600"
          }
        >
          Monthly Tracker
        </Button>
      </div>

      {activeTab === "tracker" ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3.5">
            <div>
              <p className="text-sm font-semibold text-slate-900">
                Monthly Attendance Tracker ({trackerMonth})
              </p>
              <p className="text-xs text-slate-500">
                Lifecycle: DRAFT → Finalize &amp; Verify → Lock Month for Payroll.
              </p>
            </div>
            <Input
              type="month"
              value={trackerMonth}
              onChange={(e) => setTrackerMonth(e.target.value)}
              className="w-44 h-9 text-xs"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">Employee</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Working</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Present</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Late</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Half</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Absent</th>
                    <th className="px-4 py-2.5 text-right font-semibold">Worked</th>
                    <th className="px-4 py-2.5 text-left font-semibold">Status</th>
                    <th className="px-4 py-2.5 text-center font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {trackerLoading ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        Syncing monthly trackers...
                      </td>
                    </tr>
                  ) : (trackerData?.trackers ?? []).length === 0 ? (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-400">
                        No employees found for {trackerMonth}.
                      </td>
                    </tr>
                  ) : (
                    trackerData?.trackers.map((t) => (
                      <tr key={t._id}>
                        <td className="px-4 py-2.5">
                          <span className="font-semibold text-slate-900">
                            {t.fullName}
                          </span>{" "}
                          <span className="font-mono text-[11px] text-slate-400">
                            {t.employeeId}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {t.totalWorkingDays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {t.presentDays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {t.lateDays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {t.halfDays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {t.absentDays}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono">
                          {(t.totalWorkedMinutes / 60).toFixed(1)}h
                        </td>
                        <td className="px-4 py-2.5">
                          <Badge
                            variant="outline"
                            className={`text-[10px] ${
                              t.status === "LOCKED"
                                ? "border-rose-200 bg-rose-50 text-rose-700"
                                : t.status === "FINALIZED"
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-slate-200 bg-slate-100 text-slate-700"
                            }`}
                          >
                            {t.status}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px]"
                              onClick={() => setDailyLogTarget(t.employeeProfileId)}
                            >
                              <Eye className="h-3 w-3 mr-1" />
                              Daily Log
                            </Button>
                            {(actor?.hierarchyLevel ?? 7) <= 4 &&
                              t.status === "DRAFT" && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px] text-emerald-700 border-emerald-200"
                                  onClick={() =>
                                    handleTransitionTracker(t._id, "FINALIZE")
                                  }
                                >
                                  <ShieldCheck className="h-3 w-3 mr-1" />
                                  Finalize &amp; Verify
                                </Button>
                              )}
                            {(actor?.hierarchyLevel ?? 7) <= 4 &&
                              t.status === "FINALIZED" && (
                                <Button
                                  size="sm"
                                  className="h-7 text-[11px] bg-slate-900 text-white"
                                  onClick={() =>
                                    handleTransitionTracker(t._id, "LOCK")
                                  }
                                >
                                  <Lock className="h-3 w-3 mr-1" />
                                  Lock Month
                                </Button>
                              )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : activeTab === "logs" ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
            <div>
              <Input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="h-9"
              />
            </div>
            <InfiniteScrollSelect
              value={orgFilter}
              onChange={(val) => {
                setOrgFilter(val || "ALL");
                setDeptFilter("ALL");
              }}
              onSearchChange={setOrgSearch}
              options={orgOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Organisations"
              selectedLabel={
                orgOptions.find((o) => o.value === orgFilter)?.label
              }
            />
            <InfiniteScrollSelect
              value={deptFilter}
              onChange={(val) => setDeptFilter(val || "ALL")}
              onSearchChange={setDeptSearch}
              options={deptOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Departments"
              selectedLabel={
                deptOptions.find((d) => d.value === deptFilter)?.label
              }
            />
            <InfiniteScrollSelect
              value={statusFilter}
              onChange={(val) => setStatusFilter(val || "ALL")}
              onSearchChange={setStatusSearch}
              options={filteredStatusOptions}
              fetchNextPage={noopFetchNext}
              placeholder="All Statuses"
              selectedLabel={
                ATTENDANCE_STATUS_OPTIONS.find((s) => s.value === statusFilter)
                  ?.label
              }
            />
          </div>

          <DataTable
            columns={columns}
            data={attData?.records ?? []}
            totalCount={attData?.total ?? 0}
            pageCount={attData?.pageCount ?? 1}
            pagination={pagination}
            onPaginationChange={setPagination}
            sorting={sorting}
            onSortingChange={setSorting}
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Search employee name or code..."
            isLoading={attLoading}
            ariaLabel="Attendance Register"
          />
        </>
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
          {corrLoading ? (
            <p className="p-8 text-center text-xs text-slate-500">
              Loading correction requests...
            </p>
          ) : (corrData?.corrections ?? []).length === 0 ? (
            <p className="p-8 text-center text-xs text-slate-500">
              No correction requests found.
            </p>
          ) : (
            corrData?.corrections.map((c) => {
              const isSelfRequest = actor?.id === c.requestedBy;
              return (
                <div
                  key={c._id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-slate-900">
                        {c.fullName}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {c.employeeId}
                      </span>
                      <Badge
                        variant="outline"
                        className="text-[10px] border-slate-200 bg-slate-50"
                      >
                        {c.attendanceDate} · {c.requestedStatus}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`text-[10px] ${
                          c.status === "APPROVED"
                            ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                            : c.status === "REJECTED"
                              ? "border-rose-200 bg-rose-50 text-rose-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                        }`}
                      >
                        {c.status}
                      </Badge>
                    </div>
                    <p className="text-xs text-slate-600">
                      Requested Punches: {c.requestedCheckIn || "—"} →{" "}
                      {c.requestedCheckOut || "—"} · Reason: {c.reason}
                    </p>
                  </div>

                  {c.status === "PENDING" && canMark && !isSelfRequest && (
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                        onClick={() => handleReviewCorrection(c._id, "APPROVED")}
                      >
                        <Check className="h-3.5 w-3.5 mr-1" />
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 text-rose-700 border-rose-200 hover:bg-rose-50"
                        onClick={() => handleReviewCorrection(c._id, "REJECTED")}
                      >
                        <X className="h-3.5 w-3.5 mr-1" />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Mark Attendance Modal */}
      <Dialog open={isMarkOpen} onOpenChange={setIsMarkOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark Employee Attendance</DialogTitle>
            <DialogDescription>
              Updates attendance metrics with full audit trail. Self-marking is blocked.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMarkAttendance} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Employee *</Label>
              <InfiniteScrollSelect
                value={mEmpId}
                onChange={(val) => setMEmpId(val)}
                onSearchChange={setEmpSearch}
                options={employeeOptions}
                fetchNextPage={noopFetchNext}
                placeholder="Select subordinate employee..."
                selectedLabel={
                  employeeOptions.find((o) => o.value === mEmpId)?.label
                }
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <Input
                  type="date"
                  required
                  value={mDate}
                  onChange={(e) => setMDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status *</Label>
                <select
                  value={mStatus}
                  onChange={(e) => setMStatus(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  {ATTENDANCE_STATUS_OPTIONS.filter((o) => o.value !== "ALL").map(
                    (o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Check-In (HH:MM)</Label>
                <Input
                  type="time"
                  value={mIn}
                  onChange={(e) => setMIn(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Check-Out (HH:MM)</Label>
                <Input
                  type="time"
                  value={mOut}
                  onChange={(e) => setMOut(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Audit Reason</Label>
              <Input
                value={mReason}
                onChange={(e) => setMReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsMarkOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Saving..." : "Save Attendance"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Bulk Mark Modal */}
      <Dialog open={isBulkOpen} onOpenChange={setIsBulkOpen}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Bulk Mark Attendance</DialogTitle>
            <DialogDescription>
              Select multiple team members to mark attendance for a single date.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleBulkMark} className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <Input
                  type="date"
                  required
                  value={bDate}
                  onChange={(e) => setBDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Status *</Label>
                <select
                  value={bStatus}
                  onChange={(e) => setBStatus(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  {ATTENDANCE_STATUS_OPTIONS.filter((o) => o.value !== "ALL").map(
                    (o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Check-In</Label>
                <Input
                  type="time"
                  value={bIn}
                  onChange={(e) => setBIn(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Check-Out</Label>
                <Input
                  type="time"
                  value={bOut}
                  onChange={(e) => setBOut(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Select Employees ({bSelectedIds.length} selected)</Label>
              <div className="max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                {employeeOptions.map((opt) => {
                  const checked = bSelectedIds.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className="flex items-center gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setBSelectedIds((prev) =>
                            e.target.checked
                              ? [...prev, opt.value]
                              : prev.filter((id) => id !== opt.value)
                          )
                        }
                      />
                      <span className="truncate">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reason</Label>
              <Input
                value={bReason}
                onChange={(e) => setBReason(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsBulkOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Processing..." : "Apply Bulk Mark"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* CSV Import Modal */}
      <Dialog open={isImportOpen} onOpenChange={setIsImportOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>CSV Attendance Import</DialogTitle>
            <DialogDescription>
              Format: employeeId,YYYY-MM-DD,STATUS,HH:MM,HH:MM,reason
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCsvImport} className="space-y-3">
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              className="w-full rounded-md border border-slate-200 p-3 font-mono text-xs"
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsImportOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Importing..." : "Import Rows"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Request Correction Modal */}
      <Dialog open={isCorrectionOpen} onOpenChange={setIsCorrectionOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Request Attendance Correction</DialogTitle>
            <DialogDescription>
              Requires manager approval. Self-approval is prohibited by Maker-Checker policy.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitCorrection} className="space-y-3">
            {canMark && employeeOptions.length > 0 && (
              <div className="space-y-1.5">
                <Label>Employee (leave blank for self)</Label>
                <InfiniteScrollSelect
                  value={cEmpId}
                  onChange={(val) => setCEmpId(val)}
                  onSearchChange={setEmpSearch}
                  options={[
                    { value: "", label: "My Own Attendance" },
                    ...employeeOptions,
                  ]}
                  fetchNextPage={noopFetchNext}
                  placeholder="My Own Attendance"
                  selectedLabel={
                    cEmpId
                      ? employeeOptions.find((o) => o.value === cEmpId)?.label
                      : "My Own Attendance"
                  }
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <Input
                  type="date"
                  required
                  value={cDate}
                  onChange={(e) => setCDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Requested Status *</Label>
                <select
                  value={cStatus}
                  onChange={(e) => setCStatus(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  {ATTENDANCE_STATUS_OPTIONS.filter((o) => o.value !== "ALL").map(
                    (o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    )
                  )}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Check-In</Label>
                <Input
                  type="time"
                  value={cIn}
                  onChange={(e) => setCIn(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Check-Out</Label>
                <Input
                  type="time"
                  value={cOut}
                  onChange={(e) => setCOut(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Reason *</Label>
              <Input
                required
                value={cReason}
                onChange={(e) => setCReason(e.target.value)}
                placeholder="Explain missed punch or correction..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsCorrectionOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Submitting..." : "Submit Request"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      {/* Daily Timesheet & Working Hours Log Modal */}
      <Dialog
        open={!!dailyLogTarget}
        onOpenChange={(open) => !open && setDailyLogTarget(null)}
      >
        <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Daily Log — {dailyLogData?.employee.fullName ?? "Employee"} (
              {trackerMonth})
            </DialogTitle>
            <DialogDescription>
              {dailyLogData?.policy
                ? `Policy: ${dailyLogData.policy.name} (${dailyLogData.policy.policyType} · ${dailyLogData.policy.checkInTime}–${dailyLogData.policy.checkOutTime} · ${dailyLogData.policy.requiredDailyHours}h/day)`
                : "No policy assigned"}
            </DialogDescription>
          </DialogHeader>
          {dailyLogLoading || !dailyLogData ? (
            <p className="py-8 text-center text-xs text-slate-400">
              Loading daily timesheet...
            </p>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="text-slate-400 block">Present</span>
                  <span className="font-bold text-slate-900">
                    {dailyLogData.summary.presentDays} days
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="text-slate-400 block">Total Worked</span>
                  <span className="font-bold text-slate-900">
                    {(dailyLogData.summary.totalWorkedMinutes / 60).toFixed(1)}h
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="text-slate-400 block">Overtime</span>
                  <span className="font-bold text-slate-900">
                    {formatMinutes(dailyLogData.summary.totalOvertimeMinutes)}
                  </span>
                </div>
                <div className="rounded-lg border border-slate-200 p-3">
                  <span className="text-slate-400 block">Target / Day</span>
                  <span className="font-bold text-slate-900">
                    {(dailyLogData.summary.targetDailyMinutes / 60).toFixed(1)}h
                  </span>
                </div>
              </div>

              <div className="rounded-lg border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th className="px-3 py-2 text-left">Date</th>
                      <th className="px-3 py-2 text-left">Status</th>
                      <th className="px-3 py-2 text-left">Check-In</th>
                      <th className="px-3 py-2 text-left">Check-Out</th>
                      <th className="px-3 py-2 text-right">Worked</th>
                      <th className="px-3 py-2 text-right">Comparison</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {dailyLogData.logs.map((l) => (
                      <tr key={l._id}>
                        <td className="px-3 py-2 font-mono">{l.attendanceDate}</td>
                        <td className="px-3 py-2">
                          <Badge variant="outline" className="text-[10px]">
                            {l.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {l.actualCheckIn || "—"}
                        </td>
                        <td className="px-3 py-2 font-mono">
                          {l.actualCheckOut || "In Progress"}
                          {l.checkoutType === "AUTO_CHECKOUT" && (
                            <span className="ml-1 text-[10px] text-amber-600">
                              (Auto)
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {formatMinutes(l.totalWorkingMinutes)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          {l.overtimeMinutes > 0
                            ? `+${l.overtimeMinutes}m OT`
                            : l.deltaMinutes < 0 && l.actualCheckOut
                              ? `${l.deltaMinutes}m`
                              : "On Target"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Selfie Preview Dialog */}
      <Dialog
        open={!!previewSelfie}
        onOpenChange={(open) => !open && setPreviewSelfie(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{previewSelfie?.name} — Check-In Selfie</DialogTitle>
            {previewSelfie?.address && (
              <DialogDescription>{previewSelfie.address}</DialogDescription>
            )}
          </DialogHeader>
          {previewSelfie?.url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={previewSelfie.url}
              alt={previewSelfie.name}
              className="w-full rounded-lg border border-slate-200 object-cover"
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
