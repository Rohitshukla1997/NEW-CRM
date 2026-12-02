"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Wrench, Plus } from "lucide-react";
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

interface TicketItem {
  _id: string;
  ticketNumber: string;
  kind: string;
  customerName: string;
  subject: string;
  technicianType: string;
  assigneeName: string;
  status: string;
}

export default function SupportAndInstallationsPage() {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState("INSTALLATION");
  const [customerName, setCustomerName] = useState("");
  const [subject, setSubject] = useState("");
  const [technicianType, setTechnicianType] = useState("INHOUSE");

  const { data } = useQuery({
    queryKey: ["support-tickets"],
    queryFn: async () => {
      const res = await fetch("/api/v1/tickets");
      if (!res.ok) throw new Error("Failed to load tickets");
      return (await res.json()) as { data: TicketItem[] };
    },
  });

  const tickets = data?.data ?? [];

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        kind,
        customerName,
        subject,
        technicianType,
        assigneeName: "Amit Kumar",
      }),
    });
    if (!res.ok) {
      toast.error("Failed to create ticket");
      return;
    }
    toast.success("Work order / ticket created");
    setCustomerName("");
    setSubject("");
    await queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
  };

  const handleResolve = async (id: string) => {
    const res = await fetch("/api/v1/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, status: "RESOLVED" }),
    });
    if (!res.ok) return;
    toast.success("Marked resolved");
    await queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
          <Wrench className="h-5 w-5 text-[#2874f0]" />
          Field Installations &amp; Support Tickets
        </h1>
        <p className="text-sm text-slate-500">
          Dispatch INHOUSE &amp; 3RD_PARTY technicians and resolve customer
          tickets.
        </p>
      </div>

      <form
        onSubmit={handleCreate}
        className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end"
      >
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Type</Label>
          <Select value={kind} onValueChange={(v) => v && setKind(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="INSTALLATION">INSTALLATION</SelectItem>
              <SelectItem value="SUPPORT">SUPPORT</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Customer</Label>
          <Input
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="e.g. Apex Fleet"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Subject</Label>
          <Input
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="e.g. Install 5 GPS units"
            required
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs font-semibold">Technician</Label>
          <Select
            value={technicianType}
            onValueChange={(v) => v && setTechnicianType(v)}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="INHOUSE">INHOUSE</SelectItem>
              <SelectItem value="3RD_PARTY">3RD_PARTY</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <Button
          type="submit"
          className="bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" />
          Create Ticket
        </Button>
      </form>

      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-2">
        {tickets.length === 0 ? (
          <p className="text-xs text-slate-500">No tickets yet.</p>
        ) : (
          tickets.map((t) => (
            <div
              key={t._id}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs"
            >
              <div>
                <p className="font-semibold text-slate-900">
                  <span className="font-mono text-slate-500 mr-2">
                    {t.ticketNumber}
                  </span>
                  {t.subject}
                </p>
                <p className="text-slate-500">
                  {t.customerName} &middot; {t.kind} ({t.technicianType}) &middot;{" "}
                  {t.assigneeName}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant="outline">{t.status}</Badge>
                {t.status !== "RESOLVED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleResolve(t._id)}
                    className="h-7 text-xs"
                  >
                    Resolve
                  </Button>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
