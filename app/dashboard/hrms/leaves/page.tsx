"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { toast } from "sonner";
import { CalendarOff, Check, Plus, Settings2, X } from "lucide-react";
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
import { useDataTable } from "@/hooks/use-data-table";
import type { SessionUser } from "@/types/auth.types";

interface LeaveBalanceRow {
  _id: string;
  leaveTypeCode: string;
  openingBalance: number;
  used: number;
  pending: number;
  closingBalance: number;
}

interface LeaveTypeOption {
  _id: string;
  code: string;
  name: string;
  isPaid: boolean;
  allowHalfDay: boolean;
}

interface LeaveApplicationRow {
  _id: string;
  userId: string;
  employeeId: string;
  fullName: string;
  leaveTypeCode: string;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  isHalfDay: boolean;
  totalDays: number;
  reason: string;
  status: string;
  appliedBy: string;
  createdAt: string;
}

const LEAVE_BADGE: Record<string, string> = {
  PENDING: "border-amber-200 bg-amber-50 text-amber-700",
  CLARIFICATION_REQUIRED: "border-sky-200 bg-sky-50 text-sky-700",
  APPROVED: "border-emerald-200 bg-emerald-50 text-emerald-700",
  REJECTED: "border-rose-200 bg-rose-50 text-rose-700",
  CANCELLED: "border-slate-200 bg-slate-100 text-slate-600",
};

export default function LeaveManagementPage() {
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [leaveTypeCode, setLeaveTypeCode] = useState("CL");
  const [startDate, setStartDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [endDate, setEndDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [isHalfDay, setIsHalfDay] = useState(false);
  const [halfDaySession, setHalfDaySession] = useState<"FIRST_HALF" | "SECOND_HALF">("FIRST_HALF");
  const [reason, setReason] = useState("");
  const [documentUrl, setDocumentUrl] = useState("");

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const actor = meData?.user;
  const canApprove = (actor?.hierarchyLevel ?? 7) <= 5;

  const { data: typesRes } = useQuery<{ types: LeaveTypeOption[] }>({
    queryKey: ["hrms-leave-types"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/leaves/types");
      if (!res.ok) return { types: [] };
      return res.json();
    },
  });

  const { data: balRes } = useQuery<{ balances: LeaveBalanceRow[] }>({
    queryKey: ["hrms-leave-balances-self"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/leaves/balances?self=true");
      if (!res.ok) return { balances: [] };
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
    storageKey: "hrms_leaves_table",
    initialPageSize: 10,
  });

  const { data: appsRes, isLoading } = useQuery<{
    applications: LeaveApplicationRow[];
    total: number;
    pageCount: number;
  }>({
    queryKey: ["hrms-leaves", apiParams, statusFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        status: statusFilter,
      });
      const res = await fetch(`/api/v1/hrms/leaves?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load leaves");
      return res.json();
    },
  });

  const handleApply = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/leaves", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          leaveTypeCode,
          startDate,
          endDate: isHalfDay ? startDate : endDate,
          isHalfDay,
          halfDaySession: isHalfDay ? halfDaySession : "",
          reason,
          documentUrl,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed to apply");
      toast.success("Leave application submitted");
      setIsApplyOpen(false);
      setReason("");
      queryClient.invalidateQueries({ queryKey: ["hrms-leaves"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-leave-balances-self"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleReview = async (
    id: string,
    action: "APPROVED" | "REJECTED" | "CANCELLED"
  ) => {
    try {
      const res = await fetch(`/api/v1/hrms/leaves/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          comment:
            action === "APPROVED"
              ? "Approved & synced to attendance"
              : action === "REJECTED"
                ? "Rejected"
                : "Cancelled by applicant",
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(`Leave ${action.toLowerCase()}`);
      queryClient.invalidateQueries({ queryKey: ["hrms-leaves"] });
      queryClient.invalidateQueries({ queryKey: ["hrms-leave-balances-self"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action blocked");
    }
  };

  const columns = useMemo<ColumnDef<LeaveApplicationRow>[]>(
    () => [
      {
        accessorKey: "employeeId",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Employee" />
        ),
        cell: ({ row }) => (
          <div>
            <span className="font-semibold text-sm text-slate-900">
              {row.original.fullName}
            </span>
            <p className="font-mono text-[11px] text-slate-500">
              {row.original.employeeId}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "leaveTypeCode",
        header: "Leave Type",
        cell: ({ row }) => (
          <div>
            <span className="font-medium text-xs text-slate-900">
              {row.original.leaveTypeName}
            </span>
            <p className="text-[11px] text-slate-500">
              {row.original.totalDays} day(s)
              {row.original.isHalfDay ? " (Half Day)" : ""}
            </p>
          </div>
        ),
      },
      {
        accessorKey: "startDate",
        header: "Dates",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-700">
            {row.original.startDate} → {row.original.endDate}
          </span>
        ),
      },
      {
        accessorKey: "reason",
        header: "Reason",
        cell: ({ row }) => (
          <p className="text-xs text-slate-600 max-w-xs truncate">
            {row.original.reason}
          </p>
        ),
      },
      {
        accessorKey: "status",
        header: "Status",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={`text-[10px] ${
              LEAVE_BADGE[row.original.status] ?? LEAVE_BADGE.PENDING
            }`}
          >
            {row.original.status}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <div className="text-center">Actions</div>,
        cell: ({ row }) => {
          const isPending = row.original.status === "PENDING";
          const isApplicant = actor?.id === row.original.appliedBy;
          if (!isPending) {
            return <div className="text-center text-[11px] text-slate-400">—</div>;
          }
          return (
            <div className="flex items-center justify-center gap-1.5">
              {canApprove && !isApplicant && (
                <>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-7 w-7 text-emerald-700 border-emerald-200"
                    onClick={() => handleReview(row.original._id, "APPROVED")}
                    title="Approve"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-7 w-7 text-rose-700 border-rose-200"
                    onClick={() => handleReview(row.original._id, "REJECTED")}
                    title="Reject"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </>
              )}
              {isApplicant && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 text-[11px]"
                  onClick={() => handleReview(row.original._id, "CANCELLED")}
                >
                  Cancel
                </Button>
              )}
            </div>
          );
        },
      },
    ],
    [actor?.id, canApprove]
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarOff className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Leave Management
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Apply for leave, track balances, and process hierarchical approvals synced to attendance.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/hrms/leaves/policies">
            <Button variant="outline" size="sm" className="h-9">
              <Settings2 className="h-3.5 w-3.5 mr-1.5" />
              Leave Policies
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setIsApplyOpen(true)}
            className="h-9 bg-slate-900 hover:bg-slate-800 text-white"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Apply Leave
          </Button>
        </div>
      </div>

      {/* My Leave Balances */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {(balRes?.balances ?? []).map((b) => (
          <div
            key={b._id}
            className="rounded-xl border border-slate-200 bg-white p-4"
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-bold text-slate-800">
                {b.leaveTypeCode}
              </span>
              <span className="text-[11px] text-slate-400">Available</span>
            </div>
            <p className="text-2xl font-bold text-slate-900 mt-1">
              {b.closingBalance}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Used {b.used} · Pending {b.pending} · Opening {b.openingBalance}
            </p>
          </div>
        ))}
      </div>

      {/* Status filter pills */}
      <div className="flex items-center gap-2 flex-wrap">
        {["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"].map((s) => (
          <Button
            key={s}
            size="sm"
            variant={statusFilter === s ? "default" : "outline"}
            onClick={() => setStatusFilter(s)}
            className={
              statusFilter === s ? "bg-slate-900 text-white h-8" : "h-8 text-xs"
            }
          >
            {s}
          </Button>
        ))}
      </div>

      <DataTable
        columns={columns}
        data={appsRes?.applications ?? []}
        totalCount={appsRes?.total ?? 0}
        pageCount={appsRes?.pageCount ?? 1}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Filter applications..."
        isLoading={isLoading}
        ariaLabel="Leave Applications"
      />

      <Dialog open={isApplyOpen} onOpenChange={setIsApplyOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Apply for Leave</DialogTitle>
            <DialogDescription>
              Published holidays in the selected range are excluded automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleApply} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Leave Type *</Label>
              <select
                value={leaveTypeCode}
                onChange={(e) => setLeaveTypeCode(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                {(typesRes?.types ?? []).map((t) => (
                  <option key={t._id} value={t.code}>
                    {t.name} ({t.code})
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Start Date *</Label>
                <Input
                  type="date"
                  required
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>End Date *</Label>
                <Input
                  type="date"
                  required
                  disabled={isHalfDay}
                  value={isHalfDay ? startDate : endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                />
              </div>
            </div>
            <div className="flex items-center gap-4 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isHalfDay}
                  onChange={(e) => setIsHalfDay(e.target.checked)}
                />
                <span>Half Day</span>
              </label>
              {isHalfDay && (
                <select
                  value={halfDaySession}
                  onChange={(e) =>
                    setHalfDaySession(
                      e.target.value as "FIRST_HALF" | "SECOND_HALF"
                    )
                  }
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs"
                >
                  <option value="FIRST_HALF">First Half</option>
                  <option value="SECOND_HALF">Second Half</option>
                </select>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Reason *</Label>
              <Input
                required
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Reason for leave..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Supporting Document URL (Optional)</Label>
              <Input
                value={documentUrl}
                onChange={(e) => setDocumentUrl(e.target.value)}
                placeholder="https://..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsApplyOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Submitting..." : "Submit Application"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
