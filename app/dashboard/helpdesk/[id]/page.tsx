"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Layers,
  Loader2,
  Lock,
  Mail,
  MessageSquare,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
  Ticket as TicketIcon,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { formatWorkingDuration, PRIORITY_BADGE, STATUS_BADGE } from "@/lib/helpdesk/ui";

type TicketDetail = {
  _id: string;
  ticketNumber: string;
  subject: string;
  description: string;
  channel: string;
  status: string;
  priority: string;
  category: string;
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
  totalOnHoldMinutes: number;
  slaBreached: boolean;
  createdByName: string;
  statusHistory?: {
    fromStatus: string;
    toStatus: string;
    changedAt: string;
    changedByName: string;
    durationFromPrevMs: number;
  }[];
  createdAt: string;
};

type CommentItem = {
  _id: string;
  authorName: string;
  authorType: "AGENT" | "CUSTOMER" | "SYSTEM";
  isInternal: boolean;
  body: string;
  createdAt: string;
};

type CustomerRecord = {
  name: string;
  email: string;
  phone: string;
  notes?: string;
} | null;

type TicketStats = {
  totalMessages: number;
  agentReplies: number;
  internalNotes: number;
  customerMessages: number;
  firstResponseMinutes: number | null;
  resolutionMinutes: number | null;
  customerTicketCount: number;
};

type AssignedUserInfo = {
  _id: string;
  name: string;
  email?: string;
  department: string;
  hierarchyLevel: number;
  roleTitle?: string;
} | null;

const LIFECYCLE_STEPS = ["OPEN", "REPLIED", "ON_HOLD", "RESOLVED"];

export default function HelpdeskTicket360Page() {
  const params = useParams<{ id: string }>();
  const ticketId = params?.id;

  const [ticket, setTicket] = useState<TicketDetail | null>(null);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [customer, setCustomer] = useState<CustomerRecord>(null);
  const [stats, setStats] = useState<TicketStats | null>(null);
  const [assignedToInfo, setAssignedToInfo] = useState<AssignedUserInfo>(null);
  const [loading, setLoading] = useState(true);

  const [replyBody, setReplyBody] = useState("");
  const [isInternal, setIsInternal] = useState(false);
  const [sendingReply, setSendingReply] = useState(false);

  const load360 = useCallback(async () => {
    if (!ticketId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/v1/helpdesk/tickets/${ticketId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load ticket");
      setTicket(json.ticket);
      setComments(json.comments || []);
      setCustomer(json.customer || null);
      setStats(json.stats || null);
      setAssignedToInfo(json.assignedToInfo || null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load 360 view");
    } finally {
      setLoading(false);
    }
  }, [ticketId]);

  useEffect(() => {
    load360();
  }, [load360]);

  const sendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!replyBody.trim() || !ticket || sendingReply) return;
    setSendingReply(true);
    try {
      const res = await fetch(`/api/v1/helpdesk/tickets/${ticket._id}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body: replyBody, isInternal, authorType: "AGENT" }),
      });
      const json = await res.json();
      if (!res.ok) return toast.error(json.error || "Failed to send reply");
      toast.success(isInternal ? "Internal note added" : "Reply sent");
      setReplyBody("");
      await load360();
    } finally {
      setSendingReply(false);
    }
  };

  if (loading && !ticket) {
    return (
      <div className="p-10 flex flex-col items-center justify-center gap-3 text-xs text-slate-500">
        <div className="h-8 w-8 rounded-full border-2 border-slate-900 border-t-transparent animate-spin" />
        <span>Loading 360° Ticket Intelligence...</span>
      </div>
    );
  }

  if (!ticket) {
    return (
      <div className="p-8 space-y-3">
        <div className="text-sm text-slate-600">Ticket not found.</div>
        <Link href="/dashboard/helpdesk">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back to Tickets
          </Button>
        </Link>
      </div>
    );
  }

  const totalWorkingMs = Math.max(
    0,
    (ticket.resolvedAt ? new Date(ticket.resolvedAt).getTime() : Date.now()) -
      new Date(ticket.createdAt).getTime()
  );
  const currentStepIdx = Math.max(0, LIFECYCLE_STEPS.indexOf(ticket.status));

  return (
    <div className="space-y-5 pb-8">
      {/* Dark Navy Hero Command Header */}
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3 }}
        className="relative overflow-hidden rounded-2xl bg-[#1e2330] text-white p-5 shadow-lg border border-[#2d3446]"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <Link href="/dashboard/helpdesk">
              <Button
                variant="outline"
                size="sm"
                className="h-8 bg-white/10 border-white/15 text-white hover:bg-white/20 hover:text-white"
              >
                <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back
              </Button>
            </Link>
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono px-2 py-0.5 rounded bg-white/10 text-slate-200 border border-white/10">
                  {ticket.ticketNumber}
                </span>
                <span className="text-slate-400">· {ticket.category || "General"}</span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-blue-500/20 text-blue-200 border border-blue-400/30">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
                  {ticket.status}
                </span>
                <span className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold ${PRIORITY_BADGE[ticket.priority] || ""}`}>
                  {ticket.priority}
                </span>
              </div>
              <h1 className="text-xl font-bold tracking-tight text-white mt-1.5">
                {ticket.subject}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                Opened {new Date(ticket.createdAt).toLocaleString()} by {ticket.createdByName || "System"}
              </p>
            </div>
          </div>

          {/* Live Working Hours Pill */}
          <div className="flex items-center gap-3 bg-white/5 border border-white/10 rounded-xl px-4 py-2.5">
            <Clock className="h-5 w-5 text-emerald-400" />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Working Time</div>
              <div className="text-base font-bold text-white tabular-nums">
                {formatWorkingDuration(totalWorkingMs)}
              </div>
            </div>
          </div>
        </div>

        {/* 360° Lifecycle Progress Bar */}
        <div className="mt-5 pt-4 border-t border-white/10 grid grid-cols-4 gap-2">
          {LIFECYCLE_STEPS.map((step, idx) => {
            const reached = idx <= currentStepIdx || ticket.status === "RESOLVED";
            const isCurrent = ticket.status === step;
            return (
              <div key={step} className="space-y-1.5">
                <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: reached ? "100%" : "0%" }}
                    transition={{ duration: 0.45, delay: idx * 0.08 }}
                    className={`h-full rounded-full ${
                      ticket.status === "RESOLVED"
                        ? "bg-emerald-400"
                        : isCurrent
                        ? "bg-blue-400"
                        : "bg-slate-400"
                    }`}
                  />
                </div>
                <div className={`text-[10px] font-semibold flex items-center gap-1 ${reached ? "text-white" : "text-slate-500"}`}>
                  {reached && <CheckCircle2 className="h-3 w-3 text-emerald-400" />}
                  {step}
                </div>
              </div>
            );
          })}
        </div>
      </motion.div>

      {/* Main 360° Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Conversation Stream */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.05 }}
          className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden flex flex-col"
        >
          <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/70 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-blue-600" />
              360° Conversation Stream
              <span className="px-2 py-0.5 rounded-full bg-slate-200/80 text-slate-700 text-[11px] font-semibold">
                {comments.length}
              </span>
            </span>
            <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
              <Sparkles className="h-3 w-3 text-amber-500" /> Live Thread
            </span>
          </div>

          {ticket.description && (
            <div className="px-5 py-3.5 border-b border-slate-100 bg-slate-50/40 text-xs">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 mb-1">
                Initial Issue Description
              </div>
              <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{ticket.description}</p>
            </div>
          )}

          <div className="p-5 space-y-3.5 max-h-[54vh] overflow-y-auto flex-1 bg-slate-50/30">
            {comments.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                No replies yet. Start the conversation below.
              </div>
            ) : (
              comments.map((c, idx) => {
                const isAgent = c.authorType === "AGENT";
                const isSys = c.authorType === "SYSTEM";
                return (
                  <motion.div
                    key={c._id}
                    initial={{ opacity: 0, x: isAgent ? 12 : -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.25, delay: Math.min(idx * 0.04, 0.3) }}
                    className={`rounded-2xl p-3.5 border text-xs shadow-2xs ${
                      c.isInternal
                        ? "bg-amber-50/90 border-amber-200/80"
                        : isSys
                        ? "bg-slate-100 border-slate-200"
                        : isAgent
                        ? "bg-white border-blue-200/80 ml-4"
                        : "bg-white border-slate-200 mr-4"
                    }`}
                  >
                    <div className="flex justify-between items-center mb-1.5">
                      <span className="font-semibold text-slate-900 flex items-center gap-1.5">
                        <span className="h-6 w-6 rounded-full bg-slate-900 text-white text-[10px] flex items-center justify-center font-bold">
                          {(c.authorName || "S").charAt(0).toUpperCase()}
                        </span>
                        {c.isInternal && <Lock className="h-3 w-3 text-amber-600" />}
                        <span>{c.authorName}</span>
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {c.isInternal ? "Internal Note" : c.authorType}
                        </span>
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {new Date(c.createdAt).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-slate-700 leading-relaxed whitespace-pre-wrap pl-7">{c.body}</p>
                  </motion.div>
                );
              })
            )}
          </div>

          <form onSubmit={sendReply} className="p-4 border-t border-slate-200 bg-white space-y-2.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsInternal(false)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
                  !isInternal ? "bg-[#1e2330] text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Public Reply
              </button>
              <button
                type="button"
                onClick={() => setIsInternal(true)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                  isInternal ? "bg-amber-600 text-white shadow-xs" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Lock className="h-3 w-3" /> Internal Note
              </button>
            </div>
            <div className="flex gap-2">
              <textarea
                rows={2}
                disabled={sendingReply}
                value={replyBody}
                onChange={(e) => setReplyBody(e.target.value)}
                placeholder={isInternal ? "Add private internal note for your team..." : "Write reply to customer..."}
                className={`flex-1 rounded-xl border p-2.5 text-xs focus:outline-none focus:ring-2 disabled:opacity-60 ${
                  isInternal
                    ? "border-amber-300 bg-amber-50/40 focus:ring-amber-200"
                    : "border-slate-200 focus:ring-slate-200"
                }`}
              />
              <Button
                type="submit"
                size="sm"
                disabled={sendingReply || !replyBody.trim()}
                className="self-end rounded-xl bg-[#1e2330] hover:bg-slate-800 h-9 px-4"
              >
                {sendingReply ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Submitting...
                  </>
                ) : (
                  <>
                    <Send className="h-3.5 w-3.5 mr-1.5" /> Send
                  </>
                )}
              </Button>
            </div>
          </form>
        </motion.div>

        {/* Right: 360° Intelligence Cards */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.1 }}
          className="lg:col-span-4 space-y-4 text-xs"
        >
          {/* Customer 360 */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <User className="h-4 w-4 text-blue-600" /> Customer 360°
              </div>
              <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold">
                {stats?.customerTicketCount ?? 1} Tickets
              </span>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-[#1e2330] text-white font-bold text-sm flex items-center justify-center shrink-0">
                {ticket.customerName.charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0">
                <div className="font-semibold text-slate-900 text-sm truncate">{ticket.customerName}</div>
                {ticket.customerEmail && (
                  <div className="text-slate-500 flex items-center gap-1 truncate">
                    <Mail className="h-3 w-3 shrink-0" /> {ticket.customerEmail}
                  </div>
                )}
                {ticket.customerPhone && (
                  <div className="text-slate-500 flex items-center gap-1">
                    <Phone className="h-3 w-3 shrink-0" /> {ticket.customerPhone}
                  </div>
                )}
              </div>
            </div>
            {customer?.notes && (
              <div className="p-2.5 bg-slate-50 rounded-xl text-[11px] text-slate-600 border border-slate-100">
                {customer.notes}
              </div>
            )}
          </div>

          {/* Ticket Details & Assigned Owner */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
            <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <TicketIcon className="h-4 w-4 text-indigo-600" /> Ticket Details
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between">
              <span className="text-slate-500 flex items-center gap-1.5">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> Assigned To
              </span>
              {assignedToInfo ? (
                <div className="text-right">
                  <div className="font-semibold text-slate-900">{assignedToInfo.name}</div>
                  <div className="text-[10px] text-slate-500">
                    L{assignedToInfo.hierarchyLevel}
                    {assignedToInfo.roleTitle ? ` · ${assignedToInfo.roleTitle}` : ""}
                  </div>
                </div>
              ) : (
                <strong className="text-slate-900">{ticket.assignedToName || "Unassigned"}</strong>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="p-2 rounded-lg bg-slate-50/70">
                <div className="text-[10px] text-slate-400">Category</div>
                <div className="font-medium text-slate-800">{ticket.category}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50/70">
                <div className="text-[10px] text-slate-400">Created By</div>
                <div className="font-medium text-slate-800 truncate">{ticket.createdByName || "System"}</div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50/70">
                <div className="text-[10px] text-slate-400">First Resp Due</div>
                <div className="font-medium text-slate-800">
                  {ticket.firstResponseDueAt ? new Date(ticket.firstResponseDueAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                </div>
              </div>
              <div className="p-2 rounded-lg bg-slate-50/70">
                <div className="text-[10px] text-slate-400">Resolution Due</div>
                <div className="font-medium text-slate-800">
                  {ticket.resolutionDueAt ? new Date(ticket.resolutionDueAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
                </div>
              </div>
            </div>
          </div>

          {/* Status Change & Working Hours Visual Timeline */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-600" /> Status & Working Hours
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-900 text-white">
                {formatWorkingDuration(totalWorkingMs)}
              </span>
            </div>

            <div className="relative pl-4 space-y-3 max-h-64 overflow-y-auto before:content-[''] before:absolute before:left-[5px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
              {(!ticket.statusHistory || ticket.statusHistory.length === 0) ? (
                <div className="relative">
                  <span className="absolute -left-4 top-1.5 h-2.5 w-2.5 rounded-full bg-blue-600 ring-4 ring-white" />
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                    <div className="flex justify-between items-center">
                      <span className={`px-1.5 py-0.5 rounded border text-[10px] ${STATUS_BADGE[ticket.status] || ""}`}>
                        {ticket.status}
                      </span>
                      <span className="text-[10px] text-slate-400">{new Date(ticket.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="text-[11px] text-slate-600">Opened by {ticket.createdByName || "System"}</div>
                  </div>
                </div>
              ) : (
                ticket.statusHistory.map((h, idx) => (
                  <div key={idx} className="relative">
                    <span
                      className={`absolute -left-4 top-2 h-2.5 w-2.5 rounded-full ring-4 ring-white ${
                        h.toStatus === "RESOLVED" ? "bg-emerald-500" : "bg-blue-600"
                      }`}
                    />
                    <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1 flex-wrap">
                          {h.fromStatus && (
                            <>
                              <span className={`px-1.5 py-0.5 rounded border text-[10px] ${STATUS_BADGE[h.fromStatus] || ""}`}>
                                {h.fromStatus}
                              </span>
                              <span className="text-slate-400">→</span>
                            </>
                          )}
                          <span className={`px-1.5 py-0.5 rounded border text-[10px] ${STATUS_BADGE[h.toStatus] || ""}`}>
                            {h.toStatus}
                          </span>
                        </div>
                        {h.durationFromPrevMs > 0 && (
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-1.5 py-0.5 rounded-full">
                            +{formatWorkingDuration(h.durationFromPrevMs)}
                          </span>
                        )}
                      </div>
                      <div className="flex justify-between items-center text-[10px] text-slate-500">
                        <span>By {h.changedByName || "System"}</span>
                        <span>{new Date(h.changedAt).toLocaleString()}</span>
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* 360° Metrics */}
          {stats && (
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
              <div className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Layers className="h-4 w-4 text-purple-600" /> 360° Metrics
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Total Messages</div>
                  <div className="text-base font-bold text-slate-900">{stats.totalMessages}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Agent Replies</div>
                  <div className="text-base font-bold text-blue-700">{stats.agentReplies}</div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500">First Response</div>
                  <div className="text-sm font-bold text-slate-900">
                    {stats.firstResponseMinutes !== null ? `${stats.firstResponseMinutes}m` : "Pending"}
                  </div>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                  <div className="text-[10px] text-slate-500">Resolution Time</div>
                  <div className="text-sm font-bold text-emerald-700">
                    {stats.resolutionMinutes !== null ? `${stats.resolutionMinutes}m` : "Open"}
                  </div>
                </div>
              </div>
            </div>
          )}
        </motion.div>
      </div>
    </div>
  );
}
