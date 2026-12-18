"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Mail,
  Plus,
  Search,
  MessageSquare,
  Lock,
  Send,
  Sparkles,
  GitMerge,
  Scissors,
  Clock,
  Tag,
  Bookmark,
  Smile,
  AtSign,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatSlaCountdown, PRIORITY_BADGE, STATUS_BADGE } from "@/lib/helpdesk/ui";

type Ticket = {
  _id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  channel: string;
  status: string;
  priority: string;
  category: string;
  tags: string[];
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  assignedTeam: string;
  assignedToId?: string | null;
  assignedToName: string;
  slaPolicyName: string;
  firstResponseDueAt?: string | null;
  resolutionDueAt?: string | null;
  firstRespondedAt?: string | null;
  resolvedAt?: string | null;
  slaBreached: boolean;
  customFields: Record<string, unknown>;
  mergedFromTicketNumbers?: string[];
  splitFromTicketNumber?: string;
  createdAt: string;
};

type Comment = {
  _id: string;
  authorName: string;
  authorType: "AGENT" | "CUSTOMER" | "SYSTEM";
  isInternal: boolean;
  body: string;
  mentions: string[];
  reactions: { emoji: string; userId: string; userName: string }[];
  createdAt: string;
};

type SavedReply = { _id: string; title: string; shortcut: string; category: string; body: string };
type Agent = { _id: string; fullName: string; email: string; department: string };
type CustomField = { key: string; label: string; type: "text" | "number" | "select" | "date"; options?: string[] };
type FieldDep = { parentField: string; parentValue: string; childField: string; allowedOptions: string[] };

const EMOJIS = ["👍", "❤️", "🎉", "👀", "🚀"];

export default function HelpdeskTicketsPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [agents, setAgents] = useState<Agent[]>([]);
  const [savedReplies, setSavedReplies] = useState<SavedReply[]>([]);
  const [customFields, setCustomFields] = useState<CustomField[]>([]);
  const [fieldDeps, setFieldDeps] = useState<FieldDep[]>([]);
  const [availableTags, setAvailableTags] = useState<{ name: string; color: string }[]>([]);
  const [customViews, setCustomViews] = useState<{ id: string; name: string; filters: Record<string, string> }[]>([]);
  const [supportEmail, setSupportEmail] = useState("support@novacrm.io");

  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [comments, setComments] = useState<Comment[]>([]);
  const [replyBody, setReplyBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);

  const [showNewModal, setShowNewModal] = useState(false);
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [showSavedRepliesModal, setShowSavedRepliesModal] = useState(false);
  const [showMergeModal, setShowMergeModal] = useState(false);
  const [showSplitModal, setShowSplitModal] = useState(false);

  const [newForm, setNewForm] = useState({
    subject: "",
    description: "",
    customerName: "",
    customerEmail: "",
    customerPhone: "",
    priority: "MEDIUM",
    category: "General",
    channel: "MANUAL",
    customFields: {} as Record<string, string>,
  });

  const [emailSim, setEmailSim] = useState({
    fromName: "",
    fromEmail: "",
    subject: "",
    body: "",
    priority: "HIGH",
  });

  const [newReplyTemplate, setNewReplyTemplate] = useState({ title: "", shortcut: "", category: "General", body: "" });
  const [mergeSourceIds, setMergeSourceIds] = useState<string[]>([]);
  const [splitForm, setSplitForm] = useState({ newSubject: "", newDescription: "" });

  const loadTickets = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== "ALL") qs.set("status", statusFilter);
      if (priorityFilter !== "ALL") qs.set("priority", priorityFilter);
      if (search.trim()) qs.set("search", search.trim());

      const res = await fetch(`/api/v1/helpdesk/tickets?${qs.toString()}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load tickets");

      setTickets(json.data || []);
      setAgents(json.agents || []);
      setSavedReplies(json.savedReplies || []);
      if (json.config) {
        setCustomFields(json.config.customFields || []);
        setFieldDeps(json.config.fieldDependencies || []);
        setAvailableTags(json.config.tags || []);
        setCustomViews(json.config.customViews || []);
        setSupportEmail(json.config.supportEmail || "support@novacrm.io");
      }
      if (!selectedId && json.data?.length > 0) {
        setSelectedId(json.data[0]._id);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load tickets");
    } finally {
      setLoading(false);
    }
  }, [statusFilter, priorityFilter, search, selectedId]);

  useEffect(() => {
    loadTickets();
  }, [loadTickets]);

  const selectedTicket = useMemo(
    () => tickets.find((t) => t._id === selectedId) || null,
    [tickets, selectedId]
  );

  const loadComments = useCallback(async (ticketId: string) => {
    try {
      const res = await fetch(`/api/v1/helpdesk/tickets/${ticketId}/comments`);
      const json = await res.json();
      if (res.ok) setComments(json.data || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (selectedId) loadComments(selectedId);
    else setComments([]);
  }, [selectedId, loadComments]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/v1/helpdesk/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newForm),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to create ticket");
      toast.success(`Ticket ${json.data.ticketNumber} created`);
      setShowNewModal(false);
      setNewForm({
        subject: "",
        description: "",
        customerName: "",
        customerEmail: "",
        customerPhone: "",
        priority: "MEDIUM",
        category: "General",
        channel: "MANUAL",
        customFields: {},
      });
      setSelectedId(json.data._id);
      loadTickets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Create failed");
    }
  };

  const handleSimulateInboundEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/v1/helpdesk/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: emailSim.subject,
          description: emailSim.body,
          customerName: emailSim.fromName,
          customerEmail: emailSim.fromEmail,
          priority: emailSim.priority,
          channel: "EMAIL",
          supportEmailAddress: supportEmail,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Email ingest failed");
      toast.success(`Email converted to Ticket ${json.data.ticketNumber}`);
      setShowEmailModal(false);
      setEmailSim({ fromName: "", fromEmail: "", subject: "", body: "", priority: "HIGH" });
      setSelectedId(json.data._id);
      loadTickets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Email ingest failed");
    }
  };

  const handlePatchTicket = async (patch: Record<string, unknown>) => {
    if (!selectedTicket) return;
    try {
      const res = await fetch("/api/v1/helpdesk/tickets", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: selectedTicket._id, ...patch }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Update failed");
      toast.success("Ticket updated");
      loadTickets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Update failed");
    }
  };

  const handleSendComment = async () => {
    if (!selectedTicket || !replyBody.trim()) return;
    try {
      const res = await fetch(`/api/v1/helpdesk/tickets/${selectedTicket._id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyBody, isInternal, authorType: "AGENT" }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Reply failed");
      setReplyBody("");
      loadComments(selectedTicket._id);
      loadTickets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Reply failed");
    }
  };

  const handleReaction = async (commentId: string, emoji: string) => {
    if (!selectedTicket) return;
    try {
      const res = await fetch(`/api/v1/helpdesk/tickets/${selectedTicket._id}/comments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId, emoji }),
      });
      if (res.ok) loadComments(selectedTicket._id);
    } catch {
      // ignore
    }
  };

  const handleCreateSavedReply = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch("/api/v1/helpdesk/saved-replies", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newReplyTemplate),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed");
      toast.success("Saved reply added");
      setNewReplyTemplate({ title: "", shortcut: "", category: "General", body: "" });
      loadTickets();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  };

  const handleDeleteSavedReply = async (id: string) => {
    await fetch(`/api/v1/helpdesk/saved-replies?id=${id}`, { method: "DELETE" });
    loadTickets();
  };

  const handleMerge = async () => {
    if (!selectedTicket || mergeSourceIds.length === 0) return;
    try {
      const res = await fetch("/api/v1/helpdesk/tickets/split-merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "MERGE", targetTicketId: selectedTicket._id, sourceTicketIds: mergeSourceIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Merge failed");
      toast.success(`Merged ${json.mergedNumbers?.join(", ")} into ${selectedTicket.ticketNumber}`);
      setShowMergeModal(false);
      setMergeSourceIds([]);
      loadTickets();
      loadComments(selectedTicket._id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Merge failed");
    }
  };

  const handleSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket) return;
    try {
      const res = await fetch("/api/v1/helpdesk/tickets/split-merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SPLIT",
          sourceTicketId: selectedTicket._id,
          newSubject: splitForm.newSubject,
          newDescription: splitForm.newDescription,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Split failed");
      toast.success(`Split into new ticket ${json.data.ticketNumber}`);
      setShowSplitModal(false);
      setSplitForm({ newSubject: "", newDescription: "" });
      loadTickets();
      loadComments(selectedTicket._id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Split failed");
    }
  };

  const getFilteredOptions = (field: CustomField) => {
    const base = field.options || [];
    const matchingDeps = fieldDeps.filter(
      (d) => d.childField === field.key && newForm.customFields[d.parentField] === d.parentValue
    );
    if (matchingDeps.length === 0) return base;
    const allowed = new Set(matchingDeps.flatMap((d) => d.allowedOptions));
    return base.filter((o) => allowed.has(o));
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Helpdesk — Ticket Management</h1>
          <p className="text-xs text-slate-500">
            Email-to-ticket ({supportEmail}), SLA timers, internal @mentions, saved replies, and split/merge.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setShowEmailModal(true)}>
            <Mail className="h-3.5 w-3.5 mr-1.5" /> Email-to-Ticket
          </Button>
          <Button variant="outline" size="sm" onClick={() => setShowSavedRepliesModal(true)}>
            <Bookmark className="h-3.5 w-3.5 mr-1.5" /> Saved Replies ({savedReplies.length})
          </Button>
          <Button size="sm" onClick={() => setShowNewModal(true)}>
            <Plus className="h-3.5 w-3.5 mr-1.5" /> New Ticket
          </Button>
        </div>
      </div>

      {/* Filters & Custom Views */}
      <div className="bg-white border border-slate-200 rounded-lg p-3 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ticket #, subject, customer..."
            className="pl-8 h-8 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-8 text-xs border border-slate-200 rounded-md px-2 bg-white"
        >
          <option value="ALL">All Statuses</option>
          <option value="OPEN">Open</option>
          <option value="REPLIED">Replied</option>
          <option value="ON_HOLD">On Hold</option>
          <option value="OVERDUE">Overdue</option>
          <option value="RESOLVED">Resolved</option>
          <option value="CLOSED">Closed</option>
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          className="h-8 text-xs border border-slate-200 rounded-md px-2 bg-white"
        >
          <option value="ALL">All Priorities</option>
          <option value="URGENT">Urgent</option>
          <option value="HIGH">High</option>
          <option value="MEDIUM">Medium</option>
          <option value="LOW">Low</option>
        </select>
        {customViews.map((v) => (
          <button
            key={v.id}
            onClick={() => {
              setStatusFilter(v.filters.status || "ALL");
              setPriorityFilter(v.filters.priority || "ALL");
            }}
            className="text-[11px] px-2.5 py-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700"
          >
            {v.name}
          </button>
        ))}
      </div>

      {/* Split Pane */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Ticket List */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col max-h-[72vh]">
          <div className="px-3 py-2 border-b border-slate-100 text-xs font-medium text-slate-600 flex justify-between">
            <span>Tickets ({tickets.length})</span>
            {loading && <span className="text-slate-400">Loading...</span>}
          </div>
          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {tickets.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No tickets match your filters.</div>
            ) : (
              tickets.map((t) => {
                const sla =
                  t.status === "RESOLVED" || t.status === "CLOSED"
                    ? { text: "SLA Closed", overdue: false, urgent: false }
                    : !t.firstRespondedAt
                    ? formatSlaCountdown(t.firstResponseDueAt, "Respond in")
                    : formatSlaCountdown(t.resolutionDueAt, "Resolve in");
                return (
                  <button
                    key={t._id}
                    onClick={() => setSelectedId(t._id)}
                    className={`w-full text-left p-3 hover:bg-slate-50 transition-colors ${
                      selectedId === t._id ? "bg-slate-100/80 border-l-2 border-l-slate-900" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="text-[11px] font-mono text-slate-500">{t.ticketNumber} · {t.channel}</span>
                      <span className={`text-[10px] px-1.5 py-0.5 rounded border font-medium ${STATUS_BADGE[t.status] || ""}`}>
                        {t.status}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-slate-900 truncate">{t.subject}</div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[11px] text-slate-500">
                      <span>{t.customerName} → {t.assignedToName}</span>
                      <span className={`px-1.5 py-0.5 rounded border ${PRIORITY_BADGE[t.priority] || ""}`}>
                        {t.priority}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2 text-[11px]">
                      <span className={`inline-flex items-center gap-1 ${sla.overdue ? "text-red-600 font-semibold" : sla.urgent ? "text-amber-600 font-medium" : "text-slate-500"}`}>
                        <Clock className="h-3 w-3" /> {sla.text}
                      </span>
                      {t.tags?.slice(0, 2).map((tg) => (
                        <span key={tg} className="px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded text-[10px]">
                          #{tg}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Ticket Detail & Thread */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg flex flex-col max-h-[72vh]">
          {!selectedTicket ? (
            <div className="p-12 text-center text-xs text-slate-400">Select a ticket to inspect thread and SLA details.</div>
          ) : (
            <>
              <div className="p-4 border-b border-slate-200 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono text-slate-500">
                      {selectedTicket.ticketNumber} · {selectedTicket.slaPolicyName}
                      {selectedTicket.splitFromTicketNumber && (
                        <span className="ml-2 text-indigo-600">Split from {selectedTicket.splitFromTicketNumber}</span>
                      )}
                      {selectedTicket.mergedFromTicketNumbers && selectedTicket.mergedFromTicketNumbers.length > 0 && (
                        <span className="ml-2 text-purple-600">
                          Merged: {selectedTicket.mergedFromTicketNumbers.join(", ")}
                        </span>
                      )}
                    </div>
                    <h2 className="text-base font-semibold text-slate-900 mt-0.5">{selectedTicket.subject}</h2>
                    <p className="text-xs text-slate-500">
                      {selectedTicket.customerName} {selectedTicket.customerEmail ? `(${selectedTicket.customerEmail})` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setShowMergeModal(true)}>
                      <GitMerge className="h-3 w-3 mr-1" /> Merge
                    </Button>
                    <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setShowSplitModal(true)}>
                      <Scissors className="h-3 w-3 mr-1" /> Split
                    </Button>
                  </div>
                </div>

                {/* Controls */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <select
                    value={selectedTicket.status}
                    onChange={(e) => handlePatchTicket({ status: e.target.value })}
                    className="h-8 text-xs border border-slate-200 rounded px-2 bg-white"
                  >
                    <option value="OPEN">OPEN</option>
                    <option value="REPLIED">REPLIED</option>
                    <option value="ON_HOLD">ON_HOLD</option>
                    <option value="RESOLVED">RESOLVED</option>
                    <option value="CLOSED">CLOSED</option>
                    <option value="OVERDUE">OVERDUE</option>
                  </select>
                  <select
                    value={selectedTicket.priority}
                    onChange={(e) => handlePatchTicket({ priority: e.target.value })}
                    className="h-8 text-xs border border-slate-200 rounded px-2 bg-white"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                    <option value="URGENT">URGENT</option>
                  </select>
                  <select
                    value={selectedTicket.assignedToId || ""}
                    onChange={(e) => {
                      const ag = agents.find((a) => a._id === e.target.value);
                      handlePatchTicket({
                        assignedToId: e.target.value || null,
                        assignedToName: ag ? ag.fullName : "Unassigned",
                      });
                    }}
                    className="h-8 text-xs border border-slate-200 rounded px-2 bg-white col-span-2 sm:col-span-2"
                  >
                    <option value="">Unassigned</option>
                    {agents.map((a) => (
                      <option key={a._id} value={a._id}>
                        {a.fullName} ({a.department})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Tags + Custom Fields */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  <Tag className="h-3 w-3 text-slate-400" />
                  {availableTags.map((tg) => {
                    const active = selectedTicket.tags?.includes(tg.name);
                    return (
                      <button
                        key={tg.name}
                        onClick={() => {
                          const next = active
                            ? selectedTicket.tags.filter((x) => x !== tg.name)
                            : [...(selectedTicket.tags || []), tg.name];
                          handlePatchTicket({ tags: next });
                        }}
                        className={`px-2 py-0.5 rounded-full border text-[10px] ${
                          active ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        {tg.name}
                      </button>
                    );
                  })}
                  {Object.entries(selectedTicket.customFields || {}).map(([k, v]) =>
                    v ? (
                      <span key={k} className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {k}: <strong>{String(v)}</strong>
                      </span>
                    ) : null
                  )}
                </div>
              </div>

              {/* Comments Thread */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
                {comments.map((c) => (
                  <div
                    key={c._id}
                    className={`rounded-lg p-3 border text-xs ${
                      c.isInternal
                        ? "bg-amber-50/90 border-amber-200"
                        : c.authorType === "CUSTOMER"
                        ? "bg-white border-slate-200"
                        : "bg-blue-50/40 border-blue-200"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-slate-800 flex items-center gap-1.5">
                        {c.isInternal && <Lock className="h-3 w-3 text-amber-600" />}
                        {c.authorName}
                        <span className="text-[10px] font-normal text-slate-500">
                          ({c.isInternal ? "Internal Note" : c.authorType})
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-700 whitespace-pre-wrap">{c.body}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {EMOJIS.map((em) => {
                        const count = c.reactions?.filter((r) => r.emoji === em).length || 0;
                        return (
                          <button
                            key={em}
                            onClick={() => handleReaction(c._id, em)}
                            className={`px-1.5 py-0.5 rounded border text-[11px] hover:bg-white ${
                              count > 0 ? "bg-white border-slate-300 font-medium" : "border-transparent text-slate-400"
                            }`}
                          >
                            {em} {count > 0 ? count : ""}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              {/* Reply Composer */}
              <div className="p-3 border-t border-slate-200 bg-white space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setIsInternal(false)}
                      className={`px-2.5 py-1 rounded text-xs font-medium ${
                        !isInternal ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <MessageSquare className="h-3 w-3 inline mr-1" /> Public Reply
                    </button>
                    <button
                      onClick={() => setIsInternal(true)}
                      className={`px-2.5 py-1 rounded text-xs font-medium ${
                        isInternal ? "bg-amber-600 text-white" : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      <Lock className="h-3 w-3 inline mr-1" /> Internal Comment
                    </button>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value=""
                      onChange={(e) => {
                        const sr = savedReplies.find((r) => r._id === e.target.value);
                        if (sr) setReplyBody((prev) => (prev ? `${prev}\n${sr.body}` : sr.body));
                      }}
                      className="h-7 text-[11px] border border-slate-200 rounded px-2 bg-white"
                    >
                      <option value="">Insert Saved Reply...</option>
                      {savedReplies.map((sr) => (
                        <option key={sr._id} value={sr._id}>
                          {sr.title} ({sr.shortcut})
                        </option>
                      ))}
                    </select>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setReplyBody((prev) => `${prev} @${e.target.value} `);
                      }}
                      className="h-7 text-[11px] border border-slate-200 rounded px-2 bg-white"
                    >
                      <option value="">@Mention Agent...</option>
                      {agents.map((a) => (
                        <option key={a._id} value={a.fullName.replace(/\s+/g, ".")}>
                          @{a.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex gap-2">
                  <textarea
                    rows={2}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={isInternal ? "Write internal note with @mentions (hidden from customer)..." : "Write public reply to customer..."}
                    className={`flex-1 rounded-md border p-2 text-xs focus:outline-none ${
                      isInternal ? "border-amber-300 bg-amber-50/40" : "border-slate-200"
                    }`}
                  />
                  <Button onClick={handleSendComment} size="sm" className="self-end">
                    <Send className="h-3.5 w-3.5 mr-1" /> Send
                  </Button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* New Ticket Modal */}
      {showNewModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Create Support Ticket</h3>
              <button onClick={() => setShowNewModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreateTicket} className="space-y-3 text-xs">
              <Input
                required
                placeholder="Ticket Subject *"
                value={newForm.subject}
                onChange={(e) => setNewForm({ ...newForm, subject: e.target.value })}
              />
              <div className="grid grid-cols-2 gap-2">
                <Input
                  required
                  placeholder="Customer Name *"
                  value={newForm.customerName}
                  onChange={(e) => setNewForm({ ...newForm, customerName: e.target.value })}
                />
                <Input
                  placeholder="Customer Email"
                  value={newForm.customerEmail}
                  onChange={(e) => setNewForm({ ...newForm, customerEmail: e.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={newForm.priority}
                  onChange={(e) => setNewForm({ ...newForm, priority: e.target.value })}
                  className="h-9 border border-slate-200 rounded-md px-2"
                >
                  <option value="LOW">Low Priority</option>
                  <option value="MEDIUM">Medium Priority</option>
                  <option value="HIGH">High Priority</option>
                  <option value="URGENT">Urgent Priority</option>
                </select>
                <Input
                  placeholder="Category (e.g. Technical, Billing)"
                  value={newForm.category}
                  onChange={(e) => setNewForm({ ...newForm, category: e.target.value })}
                />
              </div>
              {customFields.length > 0 && (
                <div className="border-t border-slate-100 pt-2 space-y-2">
                  <div className="text-[11px] font-medium text-slate-500">Custom Fields</div>
                  <div className="grid grid-cols-2 gap-2">
                    {customFields.map((cf) => (
                      <div key={cf.key}>
                        <label className="text-[11px] text-slate-600 block mb-0.5">{cf.label}</label>
                        {cf.type === "select" ? (
                          <select
                            value={newForm.customFields[cf.key] || ""}
                            onChange={(e) =>
                              setNewForm({
                                ...newForm,
                                customFields: { ...newForm.customFields, [cf.key]: e.target.value },
                              })
                            }
                            className="w-full h-8 border border-slate-200 rounded px-2"
                          >
                            <option value="">Select {cf.label}</option>
                            {getFilteredOptions(cf).map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <Input
                            type={cf.type}
                            value={newForm.customFields[cf.key] || ""}
                            onChange={(e) =>
                              setNewForm({
                                ...newForm,
                                customFields: { ...newForm.customFields, [cf.key]: e.target.value },
                              })
                            }
                            className="h-8 text-xs"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
              <textarea
                rows={3}
                placeholder="Describe the issue..."
                value={newForm.description}
                onChange={(e) => setNewForm({ ...newForm, description: e.target.value })}
                className="w-full border border-slate-200 rounded-md p-2"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowNewModal(false)}>Cancel</Button>
                <Button type="submit" size="sm">Create Ticket</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Email-to-Ticket Modal */}
      {showEmailModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Email-to-Ticket Ingest</h3>
              <button onClick={() => setShowEmailModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <p className="text-xs text-slate-500">
              Connected support inbox: <strong>{supportEmail}</strong>. Incoming emails automatically convert to assigned tickets.
            </p>
            <form onSubmit={handleSimulateInboundEmail} className="space-y-2.5 text-xs">
              <Input required placeholder="Sender Name" value={emailSim.fromName} onChange={(e) => setEmailSim({ ...emailSim, fromName: e.target.value })} />
              <Input required type="email" placeholder="Sender Email" value={emailSim.fromEmail} onChange={(e) => setEmailSim({ ...emailSim, fromEmail: e.target.value })} />
              <Input required placeholder="Email Subject" value={emailSim.subject} onChange={(e) => setEmailSim({ ...emailSim, subject: e.target.value })} />
              <textarea required rows={3} placeholder="Email body..." value={emailSim.body} onChange={(e) => setEmailSim({ ...emailSim, body: e.target.value })} className="w-full border border-slate-200 rounded-md p-2" />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowEmailModal(false)}>Close</Button>
                <Button type="submit" size="sm">Convert Email to Ticket</Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Saved Replies Modal */}
      {showSavedRepliesModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Saved Replies Templates</h3>
              <button onClick={() => setShowSavedRepliesModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleCreateSavedReply} className="space-y-2 text-xs border-b border-slate-200 pb-3">
              <div className="grid grid-cols-2 gap-2">
                <Input required placeholder="Template Title" value={newReplyTemplate.title} onChange={(e) => setNewReplyTemplate({ ...newReplyTemplate, title: e.target.value })} />
                <Input placeholder="Shortcut (e.g. /refund)" value={newReplyTemplate.shortcut} onChange={(e) => setNewReplyTemplate({ ...newReplyTemplate, shortcut: e.target.value })} />
              </div>
              <textarea required rows={2} placeholder="Reply text..." value={newReplyTemplate.body} onChange={(e) => setNewReplyTemplate({ ...newReplyTemplate, body: e.target.value })} className="w-full border border-slate-200 rounded p-2" />
              <Button type="submit" size="sm">Add Saved Reply</Button>
            </form>
            <div className="space-y-2">
              {savedReplies.map((sr) => (
                <div key={sr._id} className="p-2.5 border border-slate-200 rounded-lg text-xs flex justify-between gap-2">
                  <div>
                    <div className="font-medium text-slate-900">{sr.title} <span className="text-slate-400">{sr.shortcut}</span></div>
                    <div className="text-slate-600 mt-0.5">{sr.body}</div>
                  </div>
                  <button onClick={() => handleDeleteSavedReply(sr._id)} className="text-red-500 hover:text-red-700">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Merge Modal */}
      {showMergeModal && selectedTicket && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Merge Tickets into {selectedTicket.ticketNumber}</h3>
              <button onClick={() => setShowMergeModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-60 overflow-y-auto space-y-1.5 text-xs">
              {tickets
                .filter((t) => t._id !== selectedTicket._id && t.status !== "CLOSED")
                .map((t) => (
                  <label key={t._id} className="flex items-center gap-2 p-2 border border-slate-200 rounded cursor-pointer">
                    <input
                      type="checkbox"
                      checked={mergeSourceIds.includes(t._id)}
                      onChange={(e) =>
                        setMergeSourceIds((prev) =>
                          e.target.checked ? [...prev, t._id] : prev.filter((id) => id !== t._id)
                        )
                      }
                    />
                    <span className="font-mono">{t.ticketNumber}</span>
                    <span className="truncate">{t.subject}</span>
                  </label>
                ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setShowMergeModal(false)}>Cancel</Button>
              <Button size="sm" onClick={handleMerge}>Merge Selected</Button>
            </div>
          </div>
        </div>
      )}

      {/* Split Modal */}
      {showSplitModal && selectedTicket && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-semibold text-slate-900">Split Ticket {selectedTicket.ticketNumber}</h3>
              <button onClick={() => setShowSplitModal(false)}><X className="h-4 w-4" /></button>
            </div>
            <form onSubmit={handleSplit} className="space-y-2.5 text-xs">
              <Input
                required
                placeholder="New Ticket Subject *"
                value={splitForm.newSubject}
                onChange={(e) => setSplitForm({ ...splitForm, newSubject: e.target.value })}
              />
              <textarea
                rows={3}
                placeholder="New Ticket Description..."
                value={splitForm.newDescription}
                onChange={(e) => setSplitForm({ ...splitForm, newDescription: e.target.value })}
                className="w-full border border-slate-200 rounded p-2"
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setShowSplitModal(false)}>Cancel</Button>
                <Button type="submit" size="sm">Create Split Ticket</Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
