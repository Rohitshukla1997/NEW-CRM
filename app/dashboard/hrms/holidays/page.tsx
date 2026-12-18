"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, CheckCircle2, Copy, Plus, Trash2 } from "lucide-react";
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
import type { SessionUser } from "@/types/auth.types";

interface HolidayRow {
  _id: string;
  name: string;
  holidayDate: string;
  holidayType: string;
  scopeType: string;
  organizationName?: string;
  isPaidHoliday: boolean;
  isOptional: boolean;
  status: "DRAFT" | "PUBLISHED";
}

export default function HolidayCalendarPage() {
  const queryClient = useQueryClient();
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [isOpen, setIsOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState("");
  const [holidayDate, setHolidayDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [holidayType, setHolidayType] = useState("PUBLIC");
  const [scopeType, setScopeType] = useState<"TENANT" | "ORGANIZATION" | "DEPARTMENT">("TENANT");
  const [isPaidHoliday, setIsPaidHoliday] = useState(true);
  const [isOptional, setIsOptional] = useState(false);

  const { data: meData } = useQuery<{ user: SessionUser }>({
    queryKey: ["auth-me"],
    queryFn: async () => {
      const res = await fetch("/api/v1/auth/me");
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });
  const canManage = (meData?.user?.hierarchyLevel ?? 7) <= 4;

  const { data, isLoading } = useQuery<{ holidays: HolidayRow[] }>({
    queryKey: ["hrms-holidays", year],
    queryFn: async () => {
      const res = await fetch(`/api/v1/hrms/holidays?year=${year}`);
      if (!res.ok) throw new Error("Failed");
      return res.json();
    },
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/hrms/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          holidayDate,
          holidayType,
          scopeType,
          isPaidHoliday,
          isOptional,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success("Holiday added");
      setIsOpen(false);
      setName("");
      queryClient.invalidateQueries({ queryKey: ["hrms-holidays"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handlePublish = async (holidayId: string) => {
    try {
      const res = await fetch("/api/v1/hrms/holidays", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ holidayId }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(
        `Holiday published & synced to ${body.syncedCount} attendance records`
      );
      queryClient.invalidateQueries({ queryKey: ["hrms-holidays"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  };

  const handleDuplicateNextYear = async () => {
    try {
      const res = await fetch("/api/v1/hrms/holidays", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "duplicate_year",
          sourceYear: year,
          targetYear: year + 1,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Failed");
      toast.success(`Copied ${body.createdCount} holidays to ${year + 1}`);
      setYear(year + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await fetch(`/api/v1/hrms/holidays?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed");
      toast.success("Holiday removed");
      queryClient.invalidateQueries({ queryKey: ["hrms-holidays"] });
    } catch {
      toast.error("Delete failed");
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-slate-800" />
            <h1 className="text-xl font-bold tracking-tight text-slate-900">
              Holiday Calendar ({year})
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Manage national, public, organisation, and department holidays synced to attendance & leave counts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value) || new Date().getFullYear())}
            className="w-24 h-9 text-xs"
          />
          {canManage && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-9"
                onClick={handleDuplicateNextYear}
              >
                <Copy className="h-3.5 w-3.5 mr-1.5" />
                Copy to {year + 1}
              </Button>
              <Button
                size="sm"
                onClick={() => setIsOpen(true)}
                className="h-9 bg-slate-900 text-white"
              >
                <Plus className="h-3.5 w-3.5 mr-1.5" />
                Add Holiday
              </Button>
            </>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {isLoading ? (
          <p className="p-8 text-center text-xs text-slate-400">
            Loading holiday calendar...
          </p>
        ) : (data?.holidays ?? []).length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            No holidays configured for {year}.
          </p>
        ) : (
          data?.holidays.map((h) => (
            <div
              key={h._id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-center gap-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-center shrink-0">
                  <span className="font-mono text-xs font-bold text-slate-900">
                    {h.holidayDate}
                  </span>
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm text-slate-900">
                      {h.name}
                    </span>
                    <Badge variant="outline" className="text-[10px]">
                      {h.holidayType}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={`text-[10px] ${
                        h.status === "PUBLISHED"
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-amber-200 bg-amber-50 text-amber-700"
                      }`}
                    >
                      {h.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Scope: {h.scopeType} · {h.isPaidHoliday ? "Paid" : "Unpaid"}
                    {h.isOptional ? " · Optional Holiday" : ""}
                  </p>
                </div>
              </div>

              {canManage && (
                <div className="flex items-center gap-2 shrink-0">
                  {h.status === "DRAFT" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-8 text-xs text-emerald-700 border-emerald-200"
                      onClick={() => handlePublish(h._id)}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                      Publish & Sync
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="outline"
                    className="h-8 w-8 text-rose-600"
                    onClick={() => handleDelete(h._id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Holiday</DialogTitle>
            <DialogDescription>
              Duplicate dates within the same scope are blocked automatically.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleCreate} className="space-y-3">
            <div className="space-y-1.5">
              <Label>Holiday Name *</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Republic Day"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Date *</Label>
                <Input
                  type="date"
                  required
                  value={holidayDate}
                  onChange={(e) => setHolidayDate(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Type</Label>
                <select
                  value={holidayType}
                  onChange={(e) => setHolidayType(e.target.value)}
                  className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
                >
                  <option value="NATIONAL">National</option>
                  <option value="PUBLIC">Public</option>
                  <option value="FESTIVAL">Festival</option>
                  <option value="REGIONAL">Regional</option>
                  <option value="ORGANIZATION">Organisation</option>
                  <option value="DEPARTMENT">Department</option>
                  <option value="OPTIONAL">Optional</option>
                </select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>Scope</Label>
              <select
                value={scopeType}
                onChange={(e) =>
                  setScopeType(
                    e.target.value as "TENANT" | "ORGANIZATION" | "DEPARTMENT"
                  )
                }
                className="w-full h-9 rounded-md border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="TENANT">All Organisations (Tenant)</option>
                <option value="ORGANIZATION">Organisation</option>
                <option value="DEPARTMENT">Department</option>
              </select>
            </div>
            <div className="flex items-center gap-6 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPaidHoliday}
                  onChange={(e) => setIsPaidHoliday(e.target.checked)}
                />
                <span>Paid Holiday</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isOptional}
                  onChange={(e) => setIsOptional(e.target.checked)}
                />
                <span>Optional Holiday</span>
              </label>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setIsOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-slate-900 text-white"
              >
                {submitting ? "Adding..." : "Save Holiday"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
