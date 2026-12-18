"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Bell,
  CalendarCheck2,
  FileText,
  HelpCircle,
  Plus,
  UserCheck,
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

interface SelfServiceData {
  profile: {
    employeeId: string;
    fullName: string;
    email: string;
    designation: string;
    organizationName: string;
    joiningDate: string;
    status: string;
    baseSalary: number;
  } | null;
  recentAttendance: {
    _id: string;
    attendanceDate: string;
    actualCheckIn: string;
    actualCheckOut: string;
    status: string;
  }[];
  upcomingShifts: {
    _id: string;
    assignmentDate: string;
    shiftName: string;
    startTime: string;
    endTime: string;
  }[];
  leaveBalances: {
    _id: string;
    leaveTypeCode: string;
    closingBalance: number;
    used: number;
  }[];
  payslips: {
    _id: string;
    payPeriod: string;
    netSalary: number;
    paymentStatus: string;
  }[];
  hrRequests: {
    _id: string;
    category: string;
    subject: string;
    status: string;
    resolutionNote?: string;
    createdAt: string;
  }[];
  unreadNotifications: number;
}

export default function EmployeeSelfServicePage() {
  const queryClient = useQueryClient();
  const [isReqOpen, setIsReqOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [category, setCategory] = useState("GENERAL");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");

  const { data, isLoading } = useQuery<SelfServiceData>({
    queryKey: ["hrms-self-service"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/self-service");
      if (!res.ok) throw new Error("Failed to load self-service portal");
      return res.json();
    },
  });

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category, subject, description }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success("HR request submitted");
      setIsReqOpen(false);
      setSubject("");
      setDescription("");
      queryClient.invalidateQueries({ queryKey: ["hrms-self-service"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="py-12 text-center text-xs text-slate-500">
        Loading your self-service workspace...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <UserCheck className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Employee Self-Service Portal
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            View your profile, shifts, attendance, leave balances, payslips, and submit HR requests.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link href="/dashboard/hrms/notifications">
            <Button variant="outline" size="sm" className="h-9">
              <Bell className="h-3.5 w-3.5 mr-1.5" />
              Notifications ({data.unreadNotifications})
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={() => setIsReqOpen(true)}
            className="h-9 bg-slate-900 text-white"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New HR Request
          </Button>
        </div>
      </div>

      {/* Profile & Leave Balances */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">My Profile</h3>
            {data.profile && (
              <Badge variant="outline" className="text-[10px]">
                {data.profile.status}
              </Badge>
            )}
          </div>
          {data.profile ? (
            <div className="text-xs space-y-1.5 text-slate-600 pt-1">
              <p className="text-sm font-bold text-slate-900">
                {data.profile.fullName}{" "}
                <span className="font-mono text-xs font-normal text-slate-400">
                  ({data.profile.employeeId})
                </span>
              </p>
              <p>{data.profile.designation}</p>
              <p>Organisation: {data.profile.organizationName || "—"}</p>
              <p>Joined: {data.profile.joiningDate}</p>
            </div>
          ) : (
            <p className="text-xs text-slate-400">Profile not synced yet.</p>
          )}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              My Leave Balances
            </h3>
            <Link
              href="/dashboard/hrms/leaves"
              className="text-xs font-medium text-slate-600 hover:text-slate-900"
            >
              Apply Leave
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {data.leaveBalances.map((b) => (
              <div
                key={b._id}
                className="rounded-lg border border-slate-200 bg-slate-50 p-3"
              >
                <span className="font-mono text-xs font-bold text-slate-700">
                  {b.leaveTypeCode}
                </span>
                <p className="text-xl font-bold text-slate-900 mt-1">
                  {b.closingBalance}
                </p>
                <span className="text-[10px] text-slate-500">
                  Used: {b.used}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Attendance, Shifts, Payslips */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 mb-3">
            <CalendarCheck2 className="h-4 w-4 text-slate-500" />
            Recent Attendance
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {data.recentAttendance.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">No records yet.</p>
            ) : (
              data.recentAttendance.slice(0, 6).map((a) => (
                <div key={a._id} className="py-2 flex items-center justify-between">
                  <span className="font-mono text-slate-700">
                    {a.attendanceDate}
                  </span>
                  <span className="text-slate-500">
                    {a.actualCheckIn || "—"} → {a.actualCheckOut || "—"}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {a.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <h3 className="text-sm font-semibold text-slate-900 mb-3">
            Upcoming Shifts
          </h3>
          <div className="divide-y divide-slate-100 text-xs">
            {data.upcomingShifts.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">
                No upcoming shifts scheduled.
              </p>
            ) : (
              data.upcomingShifts.slice(0, 6).map((s) => (
                <div key={s._id} className="py-2 flex items-center justify-between">
                  <span className="font-mono text-slate-700">
                    {s.assignmentDate}
                  </span>
                  <span className="font-medium text-slate-900">
                    {s.shiftName}
                  </span>
                  <span className="font-mono text-slate-500">
                    {s.startTime}–{s.endTime}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-slate-500" />
              My Payslips
            </h3>
            <Link
              href="/dashboard/hrms/payroll/payslips"
              className="text-xs text-slate-600 hover:text-slate-900"
            >
              View All
            </Link>
          </div>
          <div className="divide-y divide-slate-100 text-xs">
            {data.payslips.length === 0 ? (
              <p className="text-slate-400 py-4 text-center">
                No released payslips yet.
              </p>
            ) : (
              data.payslips.map((p) => (
                <div key={p._id} className="py-2 flex items-center justify-between">
                  <span className="font-mono font-semibold text-slate-900">
                    {p.payPeriod}
                  </span>
                  <span className="font-mono text-slate-700">
                    ₹{p.netSalary.toLocaleString("en-IN")}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {p.paymentStatus}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* My HR Requests */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 mb-3">
          <HelpCircle className="h-4 w-4 text-slate-500" />
          My HR Requests
        </h3>
        <div className="divide-y divide-slate-100 text-xs">
          {data.hrRequests.length === 0 ? (
            <p className="text-slate-400 py-4 text-center">
              You have not submitted any HR requests.
            </p>
          ) : (
            data.hrRequests.map((r) => (
              <div
                key={r._id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div>
                  <span className="font-semibold text-slate-900">
                    {r.subject}
                  </span>{" "}
                  <span className="text-[11px] text-slate-400">
                    ({r.category})
                  </span>
                  {r.resolutionNote && (
                    <p className="text-slate-500 mt-0.5">{r.resolutionNote}</p>
                  )}
                </div>
                <Badge variant="outline" className="text-[10px] shrink-0">
                  {r.status}
                </Badge>
              </div>
            ))
          )}
        </div>
      </div>

      <Dialog open={isReqOpen} onOpenChange={setIsReqOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Submit HR Request</DialogTitle>
            <DialogDescription>
              Track status directly from your Self-Service workspace.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmitRequest} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Category</Label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="GENERAL">General Inquiry</option>
                <option value="EXPERIENCE_LETTER">Experience Letter</option>
                <option value="SALARY_CERTIFICATE">Salary Certificate</option>
                <option value="ADDRESS_CHANGE">Address Change</option>
                <option value="BANK_UPDATE">Bank Account Update</option>
                <option value="PAYROLL_QUERY">Payroll Query</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label>Subject *</Label>
              <Input
                required
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="Brief summary..."
              />
            </div>
            <div className="space-y-1.5">
              <Label>Description *</Label>
              <textarea
                required
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-md border border-slate-200 p-2.5 text-xs"
                placeholder="Provide details..."
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsReqOpen(false)}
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
    </div>
  );
}
