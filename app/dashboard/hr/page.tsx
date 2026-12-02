"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Users, Clock, CalendarCheck } from "lucide-react";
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

interface EmployeeItem {
  _id: string;
  empCode: string;
  name: string;
  email: string;
  department: string;
  designation: string;
  baseSalary: number | string;
}

interface AttendanceItem {
  _id: string;
  employeeName: string;
  date: string;
  mode: string;
  status: string;
}

interface LeaveItem {
  _id: string;
  employeeName: string;
  leaveType: string;
  fromDate: string;
  toDate: string;
  status: string;
}

interface PayRunItem {
  _id: string;
  month: string;
  employeeCount: number;
  grossTotal: number;
  netTotal: number;
  status: string;
}

export default function HrAndPayrollPage() {
  const queryClient = useQueryClient();
  const [punchMode, setPunchMode] = useState("GEOFENCE");
  const [leaveType, setLeaveType] = useState("CASUAL");
  const [fromDate, setFromDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [toDate, setToDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );

  const { data } = useQuery({
    queryKey: ["hr-data"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hr");
      if (!res.ok) throw new Error("Failed to load HR data");
      return (await res.json()) as {
        data: {
          employees: EmployeeItem[];
          attendance: AttendanceItem[];
          leaves: LeaveItem[];
          payRuns: PayRunItem[];
        };
      };
    },
  });

  const handlePunch = async () => {
    const res = await fetch("/api/v1/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "attendance", mode: punchMode }),
    });
    if (!res.ok) return;
    toast.success(`Attendance punched (${punchMode})`);
    await queryClient.invalidateQueries({ queryKey: ["hr-data"] });
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "leave",
        leaveType,
        fromDate,
        toDate,
      }),
    });
    if (!res.ok) return;
    toast.success("Leave request submitted");
    await queryClient.invalidateQueries({ queryKey: ["hr-data"] });
  };

  const handleApproveLeave = async (id: string) => {
    const res = await fetch("/api/v1/hr", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "APPROVED" }),
    });
    const payload = (await res.json()) as { reason?: string; error?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Approval blocked");
      return;
    }
    toast.success("Leave approved");
    await queryClient.invalidateQueries({ queryKey: ["hr-data"] });
  };

  const employees = data?.data?.employees ?? [];
  const attendance = data?.data?.attendance ?? [];
  const leaves = data?.data?.leaves ?? [];
  const payRuns = data?.data?.payRuns ?? [];

  const handleRunPayroll = async () => {
    const res = await fetch("/api/v1/hr", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "payrun",
        month: new Date().toISOString().slice(0, 7),
      }),
    });
    const payload = (await res.json()) as { reason?: string; error?: string };
    if (!res.ok) {
      toast.error(payload.reason ?? payload.error ?? "Payroll run blocked");
      return;
    }
    toast.success("Monthly PayRun generated & locked");
    await queryClient.invalidateQueries({ queryKey: ["hr-data"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Users className="h-5 w-5 text-[#2874f0]" />
          HRMS, Attendance &amp; Policy-Masked Payroll
        </h1>
        <p className="text-sm text-slate-500">
          Employee directory (salaries masked unless HR/Finance/Self),
          Geofence/Biometric/Face attendance, and Maker-Checker leave approvals.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Attendance Punch */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#2874f0]" />
              <h2 className="text-sm font-bold text-slate-900">
                Attendance Punch ({attendance.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <Select
                value={punchMode}
                onValueChange={(v) => v && setPunchMode(v)}
              >
                <SelectTrigger className="h-8 w-[130px] text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="GEOFENCE">GEOFENCE</SelectItem>
                  <SelectItem value="BIOMETRIC">BIOMETRIC</SelectItem>
                  <SelectItem value="FACE_AUTH">FACE_AUTH</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                size="sm"
                onClick={handlePunch}
                className="h-8 bg-[#1e2330] text-white text-xs"
              >
                Punch In
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            {attendance.slice(0, 5).map((a) => (
              <div
                key={a._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">
                  {a.employeeName}
                </span>
                <span className="font-mono text-slate-500">
                  {a.date} &middot; {a.mode}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Leave Request */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <CalendarCheck className="h-4 w-4 text-emerald-600" />
            <h2 className="text-sm font-bold text-slate-900">
              Leave Requests ({leaves.length})
            </h2>
          </div>

          <form
            onSubmit={handleLeaveSubmit}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
          >
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Type</Label>
              <Select
                value={leaveType}
                onValueChange={(v) => v && setLeaveType(v)}
              >
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="CASUAL">CASUAL</SelectItem>
                  <SelectItem value="SICK">SICK</SelectItem>
                  <SelectItem value="EARNED">EARNED</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">From</Label>
              <Input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-8 text-xs"
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">To</Label>
              <Input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-8 text-xs"
                required
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-8 bg-[#1e2330] text-white text-xs"
            >
              Apply Leave
            </Button>
          </form>

          <div className="space-y-1.5">
            {leaves.slice(0, 4).map((l) => (
              <div
                key={l._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <div>
                  <span className="font-semibold text-slate-800">
                    {l.employeeName}
                  </span>{" "}
                  <span className="text-slate-500">
                    ({l.leaveType}: {l.fromDate})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline">{l.status}</Badge>
                  {l.status === "PENDING" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => handleApproveLeave(l._id)}
                      className="h-6 px-2 text-[11px]"
                    >
                      Approve
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Employee Master with Policy-Masked Salary */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Employee Master &amp; Compensation ({employees.length})
          </h2>
          <Button
            type="button"
            size="sm"
            onClick={handleRunPayroll}
            className="h-8 bg-[#1e2330] text-white text-xs"
          >
            Run Monthly Payroll
          </Button>
        </div>
        {payRuns.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {payRuns.map((pr) => (
              <Badge key={pr._id} variant="outline" className="font-mono text-xs">
                {pr.month}: {pr.employeeCount} staff &middot; Net $
                {pr.netTotal.toLocaleString("en-US")} ({pr.status})
              </Badge>
            ))}
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Emp Code</th>
                <th className="py-2 font-semibold">Name</th>
                <th className="py-2 font-semibold">Department</th>
                <th className="py-2 font-semibold">Designation</th>
                <th className="py-2 font-semibold text-right">Base Salary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.map((e) => (
                <tr key={e._id}>
                  <td className="py-2 font-mono font-bold text-slate-700">
                    {e.empCode}
                  </td>
                  <td className="py-2 font-semibold text-slate-900">{e.name}</td>
                  <td className="py-2">{e.department}</td>
                  <td className="py-2 text-slate-600">{e.designation}</td>
                  <td className="py-2 font-mono text-right font-bold">
                    {typeof e.baseSalary === "number"
                      ? `$${e.baseSalary.toLocaleString("en-US")}`
                      : e.baseSalary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
