"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Eye, Loader2, MessageSquare, Pencil, Plus, Search, Ticket as TicketIcon, Trash2, UserCheck, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DateRangeFilter } from "@/components/ui/date-range-filter";
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { CascadeAssigneePicker, type CascadeAgent } from "@/components/helpdesk/cascade-assignee-picker";
import { formatWorkingDuration, PRIORITY_BADGE, STATUS_BADGE, toTicketSlug } from "@/lib/helpdesk/ui";

type Ticket = {
  _id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  status: string;
  priority: string;
  category: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  assignedToId?: string | null;
  assignedToName: string;
  replyCount?: number;
  latestReply?: { body: string; authorName: string; createdAt: string } | null;
  createdByInfo?: {
    name: string;
    email?: string;
    hierarchyLevel?: number | null;
    roleTitle?: string;
    department?: string;
  };
  assignedToInfo?: {
    name: string;
    email?: string;
    hierarchyLevel?: number | null;
    roleTitle?: string;
    department?: string;
  } | null;
  resolvedAt?: string | null;
  statusHistory?: {
    fromStatus: string;
    toStatus: string;
    changedAt: string;
    changedByName: string;
    durationFromPrevMs: number;
  }[];
  createdAt?: string;
};

type Agent = CascadeAgent;

const EMPTY = {
  subject: "",
  customerId: "",
  customerName: "",
  customerEmail: "",
  customerPhone: "",
  category: "",
  priority: "MEDIUM",
  status: "OPEN",
  assignedToId: "",
  assignedToName: "Unassigned",
  description: "",
};

type LookupClient = {
  _id: string;
  name: string;
  email?: string;
  phone?: string;
};

function AnimatedCounter({ value, duration = 550 }: { value: number; duration?: number }) {
  const [display, setDisplay] = useState(0);

  useEffect(() => {
    let frameId = 0;
    const startTime = performance.now();
    const target = Math.max(0, Math.round(value));

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [value, duration]);

  return <span className="tabular-nums">{display}</span>;
}

export default function HelpdeskTicketsPage() {
  const [rows, setRows] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [categories, setCategories] = useState<{ _id: string; name: string }[]>([]);
  const [catSearch, setCatSearch] = useState("");
  const [canAssign, setCanAssign] = useState(true);
  const [actorLevel, setActorLevel] = useState<number>(0);
  const [form, setForm] = useState(EMPTY);
  const [editId, setEditId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [startDate, setStartDate] = useState<string | undefined>(undefined);
  const [endDate, setEndDate] = useState<string | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [searchInput, setSearchInput] = useState<string>("");
  const [debouncedSearch, setDebouncedSearch] = useState<string>("");
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({
    ALL: 0,
    OPEN: 0,
    REPLIED: 0,
    ON_HOLD: 0,
    RESOLVED: 0,
    OVERDUE: 0,
  });

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchInput.trim()), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const noopFetchNext = useCallback(() => {}, []);

  const [assignModalTicket, setAssignModalTicket] = useState<Ticket | null>(null);
  const [assignUserId, setAssignUserId] = useState("");

  // Client Autocomplete State
  const [clientSearchQuery, setClientSearchQuery] = useState("");
  const [clientResults, setClientResults] = useState<LookupClient[]>([]);
  const [isSearchingClients, setIsSearchingClients] = useState(false);
  const [isSearchDropdownOpen, setIsSearchDropdownOpen] = useState(false);
  const [selectedClientObj, setSelectedClientObj] = useState<LookupClient | null>(null);
  const searchDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
        setIsSearchDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  useEffect(() => {
    const q = clientSearchQuery.trim();
    if (!open || !q || selectedClientObj) {
      setClientResults([]);
      return;
    }
    const timer = setTimeout(async () => {
      setIsSearchingClients(true);
      try {
        const res = await fetch(`/api/v1/helpdesk/customers/lookup?search=${encodeURIComponent(q)}&limit=8`);
        const json = await res.json();
        if (res.ok) setClientResults(json.data || []);
      } catch {
        // ignore
      } finally {
        setIsSearchingClients(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [clientSearchQuery, open, selectedClientObj]);

  const handleSelectClient = (client: LookupClient) => {
    setSelectedClientObj(client);
    setIsSearchDropdownOpen(false);
    setClientSearchQuery("");
    setForm((prev) => ({
      ...prev,
      customerId: client._id,
      customerName: client.name,
      customerEmail: client.email || prev.customerEmail,
      customerPhone: client.phone || prev.customerPhone,
    }));
    toast.success(`Client "${client.name}" selected and details auto-filled.`);
  };

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (startDate) qs.set("startDate", startDate);
    if (endDate) qs.set("endDate", endDate);
    if (statusFilter !== "ALL") qs.set("status", statusFilter);
    if (debouncedSearch) qs.set("search", debouncedSearch);
    const query = qs.toString();
    const res = await fetch(`/api/v1/helpdesk/tickets${query ? `?${query}` : ""}`);
    const json = await res.json();
    if (res.ok) {
      setRows(json.data || []);
      if (json.statusCounts) setStatusCounts(json.statusCounts);
      setAgents(json.agents || []);
      setCategories(json.categories || []);
      setCanAssign(json.canAssign !== false);
      if (typeof json.actorLevel === "number") setActorLevel(json.actorLevel);
    }
  }, [startDate, endDate, statusFilter, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const openCreate = () => {
    setEditId(null);
    setForm(EMPTY);
    setSelectedClientObj(null);
    setClientSearchQuery("");
    setClientResults([]);
    setIsSearchDropdownOpen(false);
    setOpen(true);
  };

  const openEdit = (t: Ticket) => {
    setEditId(t._id);
    setSelectedClientObj(null);
    setClientSearchQuery("");
    setIsSearchDropdownOpen(false);
    setForm({
      subject: t.subject,
      customerId: "",
      customerName: t.customerName,
      customerEmail: t.customerEmail || "",
      customerPhone: t.customerPhone || "",
      category: t.category || "General",
      priority: t.priority || "MEDIUM",
      status: t.status || "OPEN",
      assignedToId: t.assignedToId || "",
      assignedToName: t.assignedToName || "Unassigned",
      description: t.description || "",
    });
    setOpen(true);
  };

  const openQuickAssign = (t: Ticket) => {
    setAssignModalTicket(t);
    setAssignUserId(t.assignedToId || "");
  };

  const submitQuickAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalTicket) return;
    const ag = agents.find((a) => a._id === assignUserId);
    const res = await fetch("/api/v1/helpdesk/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: assignModalTicket._id,
        assignedToId: assignUserId || null,
        assignedToName: ag ? ag.name : "Unassigned",
      }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Assignment failed");
    toast.success(ag ? `Assigned to ${ag.name} (L${ag.hierarchyLevel})` : "Ticket unassigned");
    setAssignModalTicket(null);
    load();
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/helpdesk/tickets", {
      method: editId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        editId
          ? { id: editId, ...form, assignedToId: form.assignedToId || null }
          : { ...form, assignedToId: form.assignedToId || null, channel: "MANUAL" }
      ),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to save ticket");
    toast.success(editId ? "Ticket updated" : "Ticket created");
    setOpen(false);
    setForm(EMPTY);
    setEditId(null);
    load();
  };

  const remove = async (id: string) => {
    await fetch(`/api/v1/helpdesk/tickets?id=${id}`, { method: "DELETE" });
    toast.success("Ticket deleted");
    load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Ticket Management</h1>
          <p className="text-xs text-slate-500">Create, edit, and manage support tickets.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-60">
            <DateRangeFilter
              placeholder="Filter by Date Range"
              allowFutureDates={false}
              onDateRangeChange={(_s, _e, sStr, eStr) => {
                setStartDate(sStr);
                setEndDate(eStr);
              }}
            />
          </div>
          <Button size="sm" onClick={openCreate}>
            <Plus className="h-4 w-4 mr-1.5" /> Add Ticket
          </Button>
        </div>
      </div>

      {/* Status Filter Cards with Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {[
          { key: "ALL", label: "All Tickets", tone: "text-slate-900" },
          { key: "OPEN", label: "Open (Pending)", tone: "text-blue-700" },
          { key: "REPLIED", label: "Replied", tone: "text-indigo-700" },
          { key: "ON_HOLD", label: "On Hold", tone: "text-amber-700" },
          { key: "RESOLVED", label: "Resolved", tone: "text-emerald-700" },
          { key: "OVERDUE", label: "Overdue", tone: "text-red-600" },
        ].map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              className={`text-left rounded-lg border p-3 transition-all cursor-pointer ${
                active
                  ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                  : "bg-white border-slate-200 hover:bg-slate-50"
              }`}
            >
              <div className={`text-[11px] font-medium ${active ? "text-slate-300" : "text-slate-500"}`}>
                {card.label}
              </div>
              <div className={`text-xl font-bold mt-0.5 ${active ? "text-white" : card.tone}`}>
                <AnimatedCounter value={statusCounts[card.key] ?? 0} />
              </div>
            </button>
          );
        })}
      </div>

      {/* Search Bar */}
      <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex items-center gap-2">
        <Search className="h-4 w-4 text-slate-400 shrink-0 ml-1" />
        <Input
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search by client name, ticket #, subject, or role username (created/assigned)..."
          className="border-0 shadow-none focus-visible:ring-0 h-8 text-xs"
        />
        {searchInput && (
          <button
            type="button"
            onClick={() => setSearchInput("")}
            className="text-slate-400 hover:text-slate-700 p-1"
            title="Clear search"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-xs">
          <thead className="bg-slate-50 border-b text-left text-slate-600">
            <tr>
              <th className="py-2.5 px-3">Ticket #</th>
              <th className="py-2.5 px-3">Subject</th>
              <th className="py-2.5 px-3">Latest Reply</th>
              <th className="py-2.5 px-3">Customer</th>
              <th className="py-2.5 px-3">Category</th>
              <th className="py-2.5 px-3">Priority</th>
              <th className="py-2.5 px-3">Status</th>
              <th className="py-2.5 px-3">Created By</th>
              <th className="py-2.5 px-3">Assigned To</th>
              <th className="py-2.5 px-3">Working Hrs</th>
              <th className="py-2.5 px-3">Date</th>
              <th className="py-2.5 px-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={12} className="py-8 text-center text-slate-400">
                  No tickets yet. Click Add Ticket to create one.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r._id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-3 font-mono">{r.ticketNumber}</td>
                  <td className="py-2.5 px-3 font-medium text-slate-900">
                    <div className="flex items-center gap-1.5">
                      <TicketIcon className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                      <span className="truncate max-w-[180px]">{r.subject}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 max-w-[220px]">
                    {r.latestReply ? (
                      <div className="space-y-0.5">
                        <div className="text-[11px] text-slate-800 truncate">
                          <span className="font-medium">{r.latestReply.authorName}:</span> {r.latestReply.body}
                        </div>
                        <div className="text-[10px] text-slate-400 inline-flex items-center gap-1">
                          <MessageSquare className="h-2.5 w-2.5" /> {r.replyCount || 1} messages
                        </div>
                      </div>
                    ) : (
                      <span className="text-slate-400">No replies yet</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {r.customerName} {r.customerEmail ? `· ${r.customerEmail}` : ""}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">{r.category || "General"}</td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded border text-[10px] ${PRIORITY_BADGE[r.priority] || ""}`}>
                      {r.priority}
                    </span>
                  </td>
                  <td className="py-2.5 px-3">
                    <span className={`px-2 py-0.5 rounded border text-[10px] ${STATUS_BADGE[r.status] || ""}`}>
                      {r.status}
                    </span>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    <div className="space-y-0.5">
                      <div className="font-medium text-slate-900">{r.createdByInfo?.name || "System"}</div>
                      <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1">
                        {r.createdByInfo?.hierarchyLevel !== null && r.createdByInfo?.hierarchyLevel !== undefined && (
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 border border-slate-200 font-mono text-slate-700">
                            L{r.createdByInfo.hierarchyLevel}
                          </span>
                        )}
                        {r.createdByInfo?.roleTitle && <span>{r.createdByInfo.roleTitle}</span>}
                      </div>
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-slate-600">
                    {r.assignedToInfo ? (
                      <div className="space-y-0.5">
                        <div className="font-medium text-slate-900">{r.assignedToInfo.name}</div>
                        <div className="text-[10px] text-slate-500 flex flex-wrap items-center gap-1">
                          {r.assignedToInfo.hierarchyLevel !== null && r.assignedToInfo.hierarchyLevel !== undefined && (
                            <span className="px-1.5 py-0.2 rounded bg-blue-50 border border-blue-200 font-mono text-blue-700">
                              L{r.assignedToInfo.hierarchyLevel}
                            </span>
                          )}
                          {r.assignedToInfo.roleTitle && <span>{r.assignedToInfo.roleTitle}</span>}
                        </div>
                      </div>
                    ) : (
                      <span>{r.assignedToName || "Unassigned"}</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                    {(() => {
                      if (!r.createdAt) return "—";
                      const endMs = r.resolvedAt ? new Date(r.resolvedAt).getTime() : Date.now();
                      const totalMs = Math.max(0, endMs - new Date(r.createdAt).getTime());
                      const lastChange = r.statusHistory?.length
                        ? r.statusHistory[r.statusHistory.length - 1]
                        : null;
                      return (
                        <div className="space-y-0.5">
                          <div className="font-semibold text-slate-900">
                            {formatWorkingDuration(totalMs)}
                          </div>
                          {lastChange && lastChange.fromStatus ? (
                            <div className="text-[10px] text-slate-500">
                              {lastChange.fromStatus} → {lastChange.toStatus} ({formatWorkingDuration(lastChange.durationFromPrevMs)})
                            </div>
                          ) : (
                            <div className="text-[10px] text-slate-400">
                              {r.status === "RESOLVED" ? "Resolved" : "In Progress"}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </td>
                  <td className="py-2.5 px-3 text-slate-500 whitespace-nowrap">
                    {r.createdAt ? (
                      <div>
                        <div>{new Date(r.createdAt).toLocaleDateString()}</div>
                        <div className="text-[10px] text-slate-400">
                          {new Date(r.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <Link href={`/dashboard/helpdesk/${toTicketSlug(r.subject) || r._id}`}>
                        <Button variant="outline" size="sm" className="h-7 px-2 text-slate-700" title="360° View & Conversation">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      {canAssign && (
                        <Button variant="outline" size="sm" className="h-7 px-2 text-blue-700" title="Assign Role-Wise (Upper → Lower)" onClick={() => openQuickAssign(r)}>
                          <UserCheck className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      <Button variant="outline" size="sm" className="h-7 px-2" onClick={() => openEdit(r)}>
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="outline" size="sm" className="h-7 px-2 text-red-600 hover:text-red-700" onClick={() => remove(r._id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editId ? "Edit Ticket" : "Add Ticket"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={submit} className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <Label className="text-xs">Subject *</Label>
              <Input required value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} />
            </div>
            <div className="relative" ref={searchDropdownRef}>
              <div className="flex items-center justify-between mb-1">
                <Label className="text-xs">Customer Name *</Label>
                {selectedClientObj && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded-full">
                    <CheckCircle2 className="h-2.5 w-2.5" /> Linked
                  </span>
                )}
              </div>
              <div className="relative">
                <Input
                  required
                  placeholder="Type customer name to search or add..."
                  value={form.customerName}
                  onChange={(e) => {
                    const val = e.target.value;
                    setForm({ ...form, customerId: "", customerName: val });
                    setClientSearchQuery(val);
                    setIsSearchDropdownOpen(true);
                    if (selectedClientObj) setSelectedClientObj(null);
                  }}
                  onFocus={() => {
                    if (clientSearchQuery.trim()) setIsSearchDropdownOpen(true);
                  }}
                  className={isSearchingClients ? "pr-8" : ""}
                />
                {isSearchingClients && (
                  <Loader2 className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 animate-spin text-slate-400" />
                )}
              </div>
              {isSearchDropdownOpen && clientSearchQuery.trim().length >= 1 && !selectedClientObj && (
                <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-50 max-h-52 overflow-y-auto divide-y divide-slate-100">
                  {clientResults.length > 0 ? (
                    clientResults.map((c) => (
                      <div
                        key={c._id}
                        onClick={() => handleSelectClient(c)}
                        className="p-2 hover:bg-slate-50 cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 truncate">{c.name}</div>
                          <div className="text-[10px] text-slate-500 flex items-center gap-2 flex-wrap">
                            {c.phone && <span>📞 {c.phone}</span>}
                            {c.email && <span>✉️ {c.email}</span>}
                          </div>
                        </div>
                        <Button type="button" variant="outline" size="sm" className="h-6 px-2 text-[10px]">
                          Select
                        </Button>
                      </div>
                    ))
                  ) : !isSearchingClients ? (
                    <div className="p-2.5 text-center text-[11px] text-slate-500">
                      No existing client matching &ldquo;{clientSearchQuery}&rdquo; — will auto-create on save.
                    </div>
                  ) : null}
                </div>
              )}
            </div>
            <div>
              <Label className="text-xs">Customer Email</Label>
              <Input type="email" value={form.customerEmail} onChange={(e) => setForm({ ...form, customerEmail: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Customer Phone</Label>
              <Input value={form.customerPhone} onChange={(e) => setForm({ ...form, customerPhone: e.target.value })} />
            </div>
            <div>
              <Label className="text-xs">Category</Label>
              <InfiniteScrollSelect
                value={form.category}
                onChange={(v) => setForm({ ...form, category: v })}
                placeholder="Select Category"
                onSearchChange={setCatSearch}
                fetchNextPage={noopFetchNext}
                options={categories
                  .filter((c) => !catSearch || c.name.toLowerCase().includes(catSearch.toLowerCase()))
                  .map((c) => ({ value: c.name, label: c.name }))}
                selectedLabel={form.category || undefined}
              />
            </div>
            <div>
              <Label className="text-xs">Priority</Label>
              <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
            <div>
              <Label className="text-xs">Status</Label>
              <select value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })} className="w-full h-9 border rounded px-2 bg-white">
                <option value="OPEN">OPEN</option>
                <option value="REPLIED">REPLIED</option>
                <option value="ON_HOLD">ON_HOLD</option>
                <option value="RESOLVED">RESOLVED</option>
              </select>
            </div>
            <div className="col-span-2">
              <Label className="text-xs mb-1 block">
                Assign To (L{actorLevel} → Cascading Lower Hierarchy)
              </Label>
              <CascadeAssigneePicker
                actorLevel={actorLevel}
                agents={agents}
                value={form.assignedToId}
                disabled={!canAssign}
                onChange={(userId, userName) =>
                  setForm((prev) => ({ ...prev, assignedToId: userId, assignedToName: userName }))
                }
              />
            </div>
            <div className="col-span-2">
              <Label className="text-xs">Description</Label>
              <textarea
                rows={3}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                className="w-full border border-slate-200 rounded-md p-2"
              />
            </div>
            <DialogFooter className="col-span-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" size="sm">{editId ? "Update" : "Save"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Role-Wise Upper-to-Lower Quick Assign Modal */}
      <Dialog open={!!assignModalTicket} onOpenChange={(v) => { if (!v) setAssignModalTicket(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              Assign Ticket {assignModalTicket?.ticketNumber} (L{actorLevel} → Lower Role)
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={submitQuickAssign} className="space-y-3 text-xs">
            <CascadeAssigneePicker
              actorLevel={actorLevel}
              agents={agents}
              value={assignUserId}
              disabled={!canAssign}
              onChange={(userId) => setAssignUserId(userId)}
            />
            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setAssignModalTicket(null)}>Cancel</Button>
              <Button type="submit" size="sm">Assign Ticket</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
