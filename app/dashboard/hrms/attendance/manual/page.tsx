"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  ArrowLeft,
  Camera,
  Check,
  Download,
  UserCheck,
  UserX,
  Zap,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import { PhotoAttendanceDialog } from "@/components/hrms/photo-attendance-dialog";
import { useDataTable } from "@/hooks/use-data-table";
import { fetchFlatOrgUnits } from "@/lib/hrms/org-options";
import type { SessionUser } from "@/types/auth.types";

interface UnmarkedEmployee {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  email: string;
  designation: string;
  organizationName: string;
  departmentName: string;
  tier: string;
  hierarchyLevel: number;
}

interface OrgUnitOption {
  _id: string;
  name: string;
  organizationName?: string;
}

const TIER_OPTIONS = [
  { value: "ALL", label: "All Tiers" },
  { value: "DEPARTMENT_HEAD", label: "Dept Head (L4)" },
  { value: "MANAGER", label: "Manager (L5)" },
  { value: "TEAM_LEAD", label: "Team Lead (L6)" },
  { value: "STAFF", label: "Staff (L7)" },
];

export default function ManualAttendancePage() {
  const queryClient = useQueryClient();
  const noopFetchNext = () => {};

  const [orgFilter, setOrgFilter] = useState("ALL");
  const [deptFilter, setDeptFilter] = useState("ALL");
  const [tierFilter, setTierFilter] = useState("ALL");
  const [orgSearch, setOrgSearch] = useState("");
  const [deptSearch, setDeptSearch] = useState("");
  const [tierSearch, setTierSearch] = useState("");

  const [presentPromptTarget, setPresentPromptTarget] =
    useState<UnmarkedEmployee | null>(null);
  const [selfieTarget, setSelfieTarget] = useState<UnmarkedEmployee | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const actor = meData?.user;
  const isAdmin = (actor?.hierarchyLevel ?? 7) <= 4;

  const { data: orgRes } = useQuery<{ units: OrgUnitOption[] }>({
    queryKey: ["hrms-org-units"],
    queryFn: fetchFlatOrgUnits,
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
    storageKey: "hrms_manual_attendance_table",
    initialPageSize: 10,
  });

  const { data, isLoading } = useQuery<{
    date: string;
    selfUnmarkedProfile: UnmarkedEmployee | null;
    unmarkedEmployees: UnmarkedEmployee[];
    total: number;
    pageCount: number;
  }>({
    queryKey: [
      "hrms-manual-unmarked",
      apiParams,
      orgFilter,
      deptFilter,
      tierFilter,
    ],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        organizationName: orgFilter,
        orgUnitId: deptFilter,
        tier: tierFilter,
      });
      const res = await fetch(`/api/v1/hrms/attendance/manual?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load unmarked list");
      return res.json();
    },
  });

  const refreshAll = () => {
    queryClient.invalidateQueries({ queryKey: ["hrms-manual-unmarked"] });
    queryClient.invalidateQueries({ queryKey: ["hrms-attendance"] });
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

  const filteredTierOptions = useMemo(
    () =>
      tierSearch
        ? TIER_OPTIONS.filter((t) =>
            t.label.toLowerCase().includes(tierSearch.toLowerCase())
          )
        : TIER_OPTIONS,
    [tierSearch]
  );

  const handleDirectMark = async (
    emp: UnmarkedEmployee,
    status: "PRESENT" | "ABSENT"
  ) => {
    setBusyId(emp._id);
    try {
      const res = await fetch("/api/v1/hrms/attendance/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          employeeProfileId: emp._id,
          attendanceDate: data?.date,
          status,
          withSelfie: false,
          reason:
            status === "ABSENT"
              ? "Marked absent via Manual Attendance"
              : "Marked present without selfie",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to mark");
      toast.success(`${emp.fullName} marked ${status}`);
      setPresentPromptTarget(null);
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyId(null);
    }
  };

  const handleAutoAbsent = async () => {
    try {
      const res = await fetch("/api/v1/hrms/attendance/auto-absent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ date: data?.date }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(
        `Auto-absent complete: ${body.markedAbsent} absent, ${body.markedLeave} on leave, ${body.markedHoliday} holiday`
      );
      refreshAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Auto-absent failed");
    }
  };

  const handleExportCsv = () => {
    const rows = data?.unmarkedEmployees ?? [];
    if (rows.length === 0) return;
    const header = "EmployeeID,FullName,Email,Tier,Designation,Department,Organisation";
    const lines = rows.map((r) =>
      [
        r.employeeId,
        `"${r.fullName.replace(/"/g, '""')}"`,
        r.email,
        r.tier,
        `"${r.designation.replace(/"/g, '""')}"`,
        `"${r.departmentName.replace(/"/g, '""')}"`,
        `"${r.organizationName.replace(/"/g, '""')}"`,
      ].join(",")
    );
    const blob = new Blob([[header, ...lines].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `manual-unmarked-${data?.date ?? "today"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns = useMemo<ColumnDef<UnmarkedEmployee>[]>(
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
              <span className="font-mono text-[11px] bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                {row.original.employeeId}
              </span>
            </div>
            <p className="text-xs text-slate-500">{row.original.email}</p>
          </div>
        ),
      },
      {
        accessorKey: "designation",
        header: "Role & Tier",
        cell: ({ row }) => (
          <div>
            <p className="text-xs font-medium text-slate-800">
              {row.original.designation}
            </p>
            <Badge variant="outline" className="text-[10px] mt-0.5">
              L{row.original.hierarchyLevel} · {row.original.tier}
            </Badge>
          </div>
        ),
      },
      {
        id: "org",
        header: "Organisation / Dept",
        cell: ({ row }) => (
          <div className="text-xs">
            <p className="font-medium text-slate-800">
              {row.original.departmentName || "—"}
            </p>
            <p className="text-slate-500">{row.original.organizationName || "—"}</p>
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Manual Mark</div>,
        cell: ({ row }) => {
          const emp = row.original;
          const isSelf = emp.userId === actor?.id;
          const isBusy = busyId === emp._id;
          return (
            <div className="flex items-center justify-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={isBusy}
                className="h-8 text-xs text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                onClick={() => {
                  if (isSelf) {
                    setSelfieTarget(emp);
                  } else {
                    setPresentPromptTarget(emp);
                  }
                }}
              >
                <Check className="h-3.5 w-3.5 mr-1" />
                Present
              </Button>
              {!isSelf && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isBusy}
                  className="h-8 text-xs text-rose-700 border-rose-200 hover:bg-rose-50"
                  onClick={() => handleDirectMark(emp, "ABSENT")}
                >
                  <UserX className="h-3.5 w-3.5 mr-1" />
                  Absent
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [actor?.id, busyId]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Manual Attendance ({data?.date ?? "Today"} IST)
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Unmarked employees for today in Asia/Kolkata (IST). Mark Present (with or without webcam selfie + GPS) or Absent.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link href="/dashboard/hrms/attendance/policies">
            <Button variant="outline" size="sm" className="h-9">
              Attendance Policies
            </Button>
          </Link>
          <Link href="/dashboard/hrms/attendance">
            <Button variant="outline" size="sm" className="h-9">
              <ArrowLeft className="h-3.5 w-3.5 mr-1.5" />
              Attendance Register
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="h-9"
            onClick={handleExportCsv}
            disabled={!data?.unmarkedEmployees?.length}
          >
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Export Unmarked CSV
          </Button>
          {isAdmin && (
            <Button
              size="sm"
              onClick={handleAutoAbsent}
              className="h-9 bg-slate-900 text-white"
            >
              <Zap className="h-3.5 w-3.5 mr-1.5" />
              Run Auto-Absent
            </Button>
          )}
        </div>
      </div>

      {/* Self Attendance Card (mandatory selfie) */}
      {data?.selfUnmarkedProfile && (
        <div className="rounded-xl border border-slate-300 bg-slate-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">
              Your attendance for {data.date} is pending
            </p>
            <p className="text-xs text-slate-600">
              Self-attendance requires live webcam selfie &amp; GPS verification.
            </p>
          </div>
          <Button
            size="sm"
            onClick={() => setSelfieTarget(data.selfUnmarkedProfile)}
            className="bg-slate-900 text-white h-9 shrink-0"
          >
            <Camera className="h-3.5 w-3.5 mr-1.5" />
            Check In with Selfie &amp; GPS
          </Button>
        </div>
      )}

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-slate-200 bg-white p-3.5">
        <InfiniteScrollSelect
          value={orgFilter}
          onChange={(val) => {
            setOrgFilter(val || "ALL");
            setDeptFilter("ALL");
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
          onSearchChange={setOrgSearch}
          options={orgOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Organisations"
          selectedLabel={orgOptions.find((o) => o.value === orgFilter)?.label}
        />
        <InfiniteScrollSelect
          value={deptFilter}
          onChange={(val) => {
            setDeptFilter(val || "ALL");
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
          onSearchChange={setDeptSearch}
          options={deptOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Departments"
          selectedLabel={deptOptions.find((d) => d.value === deptFilter)?.label}
        />
        <InfiniteScrollSelect
          value={tierFilter}
          onChange={(val) => {
            setTierFilter(val || "ALL");
            setPagination((p) => ({ ...p, pageIndex: 0 }));
          }}
          onSearchChange={setTierSearch}
          options={filteredTierOptions}
          fetchNextPage={noopFetchNext}
          placeholder="All Tiers"
          selectedLabel={
            TIER_OPTIONS.find((t) => t.value === tierFilter)?.label
          }
        />
      </div>

      <DataTable
        columns={columns}
        data={data?.unmarkedEmployees ?? []}
        totalCount={data?.total ?? 0}
        pageCount={data?.pageCount ?? 1}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search unmarked employee name, ID, designation..."
        isLoading={isLoading}
        ariaLabel="Unmarked Employees Today"
      />

      {/* With Selfie vs Without Selfie Prompt */}
      <Dialog
        open={!!presentPromptTarget}
        onOpenChange={(open) => !open && setPresentPromptTarget(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark Present — {presentPromptTarget?.fullName}</DialogTitle>
            <DialogDescription>
              Choose whether to capture a live webcam selfie &amp; GPS location or mark present directly.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-col sm:flex-row gap-2 sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                if (!presentPromptTarget) return;
                const t = presentPromptTarget;
                setPresentPromptTarget(null);
                setSelfieTarget(t);
              }}
            >
              <Camera className="h-3.5 w-3.5 mr-1.5" />
              With Selfie &amp; GPS
            </Button>
            <Button
              type="button"
              disabled={busyId === presentPromptTarget?._id}
              onClick={() =>
                presentPromptTarget &&
                handleDirectMark(presentPromptTarget, "PRESENT")
              }
              className="bg-slate-900 text-white"
            >
              <Check className="h-3.5 w-3.5 mr-1.5" />
              Without Selfie
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Webcam Selfie + GPS Capture Modal */}
      <PhotoAttendanceDialog
        open={!!selfieTarget}
        onOpenChange={(open) => !open && setSelfieTarget(null)}
        employee={selfieTarget}
        attendanceDate={data?.date ?? new Date().toISOString().slice(0, 10)}
        onSuccess={refreshAll}
      />
    </div>
  );
}
