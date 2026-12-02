"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Hash, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

interface HolidayItem {
  _id: string;
  name: string;
  date: string;
  type: string;
}

interface SequenceItem {
  _id: string;
  docType: string;
  prefix: string;
  nextNumber: number;
  padding: number;
}

export default function SettingsPage() {
  const queryClient = useQueryClient();
  const [holidayName, setHolidayName] = useState("");
  const [holidayDate, setHolidayDate] = useState("");
  const [docType, setDocType] = useState("INVOICE");
  const [prefix, setPrefix] = useState("INV-");
  const [nextNumber, setNextNumber] = useState("1001");

  const { data } = useQuery({
    queryKey: ["master-data"],
    queryFn: async () => {
      const res = await fetch("/api/v1/master");
      if (!res.ok) throw new Error("Failed to load master data");
      return (await res.json()) as {
        data: { holidays: HolidayItem[]; sequences: SequenceItem[] };
      };
    },
  });

  const handleAddHoliday = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "holiday",
        name: holidayName,
        date: holidayDate,
        type: "COMPANY",
      }),
    });
    if (!res.ok) {
      toast.error("Failed to save holiday");
      return;
    }
    toast.success(`Added holiday: ${holidayName}`);
    setHolidayName("");
    setHolidayDate("");
    await queryClient.invalidateQueries({ queryKey: ["master-data"] });
  };

  const handleSaveSequence = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/master", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind: "sequence",
        docType,
        prefix,
        nextNumber: Number(nextNumber) || 1,
        padding: 4,
      }),
    });
    if (!res.ok) {
      toast.error("Failed to update sequence");
      return;
    }
    toast.success(`Updated sequence for ${docType}`);
    await queryClient.invalidateQueries({ queryKey: ["master-data"] });
  };

  const holidays = data?.data?.holidays ?? [];
  const sequences = data?.data?.sequences ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
          Master Data &amp; Workspace Settings
        </h1>
        <p className="text-sm text-slate-500">
          Manage company holidays and auto-increment document number sequences.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Holidays */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              Company Holidays ({holidays.length})
            </h2>
          </div>

          <form onSubmit={handleAddHoliday} className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <Input
              value={holidayName}
              onChange={(e) => setHolidayName(e.target.value)}
              placeholder="Holiday name"
              required
            />
            <Input
              type="date"
              value={holidayDate}
              onChange={(e) => setHolidayDate(e.target.value)}
              required
            />
            <Button
              type="submit"
              className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              Add Holiday
            </Button>
          </form>

          <div className="space-y-2">
            {holidays.length === 0 ? (
              <p className="text-xs text-slate-500">No holidays added yet.</p>
            ) : (
              holidays.map((h) => (
                <div
                  key={h._id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
                >
                  <span className="font-semibold text-slate-800">{h.name}</span>
                  <span className="font-mono text-slate-500">{h.date}</span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Number Sequences */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
          <div className="flex items-center gap-2">
            <Hash className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              Document Number Sequences ({sequences.length})
            </h2>
          </div>

          <form onSubmit={handleSaveSequence} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Doc Type</Label>
              <Input
                value={docType}
                onChange={(e) => setDocType(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Prefix</Label>
              <Input
                value={prefix}
                onChange={(e) => setPrefix(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Next #</Label>
              <Input
                type="number"
                min={1}
                value={nextNumber}
                onChange={(e) => setNextNumber(e.target.value)}
                required
              />
            </div>
            <div className="flex items-end">
              <Button
                type="submit"
                className="w-full bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
              >
                Save
              </Button>
            </div>
          </form>

          <div className="space-y-2">
            {sequences.map((seq) => (
              <div
                key={seq._id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800">
                  {seq.docType}
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  {seq.prefix}
                  {String(seq.nextNumber).padStart(seq.padding, "0")}
                </Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
