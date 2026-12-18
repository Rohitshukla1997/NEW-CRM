"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, LifeBuoy, Plus, Search, Star, ThumbsDown, ThumbsUp, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STATUS_BADGE } from "@/lib/helpdesk/ui";

type KbArticle = {
  _id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  isPublished: boolean;
  views: number;
  helpfulYes: number;
  helpfulNo: number;
  authorName: string;
};

type PortalTicket = {
  _id: string;
  ticketNumber: string;
  subject: string;
  status: string;
  priority: string;
  customerName: string;
  feedbackRating?: number | null;
  createdAt: string;
};

export default function HelpdeskSelfServicePage() {
  const [tab, setTab] = useState<"PORTAL" | "KB">("PORTAL");
  const [articles, setArticles] = useState<KbArticle[]>([]);
  const [tickets, setTickets] = useState<PortalTicket[]>([]);
  const [kbSearch, setKbSearch] = useState("");

  const [portalForm, setPortalForm] = useState({
    customerName: "",
    customerEmail: "",
    subject: "",
    category: "General",
    priority: "MEDIUM",
    description: "",
  });

  const [kbForm, setKbForm] = useState({
    title: "",
    category: "Getting Started",
    summary: "",
    content: "",
  });

  const [ratingTarget, setRatingTarget] = useState<string | null>(null);
  const [ratingVal, setRatingVal] = useState(5);
  const [ratingComment, setRatingComment] = useState("");

  const load = useCallback(async () => {
    const [kbRes, tRes] = await Promise.all([
      fetch(`/api/v1/helpdesk/kb?search=${encodeURIComponent(kbSearch)}`),
      fetch("/api/v1/helpdesk/tickets"),
    ]);
    const kbJson = await kbRes.json();
    const tJson = await tRes.json();
    if (kbRes.ok) setArticles(kbJson.data || []);
    if (tRes.ok) setTickets(tJson.data || []);
  }, [kbSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const submitPortalTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/helpdesk/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...portalForm, channel: "PORTAL" }),
    });
    const json = await res.json();
    if (!res.ok) return toast.error(json.error || "Failed to raise ticket");
    toast.success(`Portal ticket ${json.data.ticketNumber} submitted`);
    setPortalForm({ customerName: "", customerEmail: "", subject: "", category: "General", priority: "MEDIUM", description: "" });
    load();
  };

  const submitRating = async (ticketId: string) => {
    const res = await fetch("/api/v1/helpdesk/tickets", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: ticketId, feedbackRating: ratingVal, feedbackComment: ratingComment }),
    });
    if (res.ok) {
      toast.success("Thank you for your feedback!");
      setRatingTarget(null);
      setRatingComment("");
      load();
    }
  };

  const createKbArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/v1/helpdesk/kb", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...kbForm, isPublished: true }),
    });
    if (!res.ok) return toast.error("Failed to publish article");
    toast.success("Knowledge Base article published");
    setKbForm({ title: "", category: "Getting Started", summary: "", content: "" });
    load();
  };

  const voteKb = async (id: string, vote: "yes" | "no") => {
    await fetch("/api/v1/helpdesk/kb", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, vote }),
    });
    load();
  };

  const deleteKb = async (id: string) => {
    await fetch(`/api/v1/helpdesk/kb?id=${id}`, { method: "DELETE" });
    load();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">Customer Self-Service</h1>
          <p className="text-xs text-slate-500">
            Customer Portal to raise/track tickets & rate resolutions, plus Public Knowledge Base & FAQs.
          </p>
        </div>
        <div className="flex gap-1.5 bg-slate-100 p-1 rounded-lg">
          <button
            onClick={() => setTab("PORTAL")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${tab === "PORTAL" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"}`}
          >
            <LifeBuoy className="h-3.5 w-3.5 inline mr-1.5" /> Customer Portal
          </button>
          <button
            onClick={() => setTab("KB")}
            className={`px-3 py-1.5 rounded-md text-xs font-medium ${tab === "KB" ? "bg-white shadow-sm text-slate-900" : "text-slate-600"}`}
          >
            <BookOpen className="h-3.5 w-3.5 inline mr-1.5" /> Public Knowledge Base
          </button>
        </div>
      </div>

      {tab === "PORTAL" ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onSubmit={submitPortalTicket} className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-4 space-y-3 text-xs">
            <h2 className="text-sm font-semibold text-slate-900">Raise a New Support Ticket</h2>
            <Input required placeholder="Your Name *" value={portalForm.customerName} onChange={(e) => setPortalForm({ ...portalForm, customerName: e.target.value })} />
            <Input type="email" placeholder="Your Email" value={portalForm.customerEmail} onChange={(e) => setPortalForm({ ...portalForm, customerEmail: e.target.value })} />
            <Input required placeholder="Subject *" value={portalForm.subject} onChange={(e) => setPortalForm({ ...portalForm, subject: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <Input placeholder="Category" value={portalForm.category} onChange={(e) => setPortalForm({ ...portalForm, category: e.target.value })} />
              <select value={portalForm.priority} onChange={(e) => setPortalForm({ ...portalForm, priority: e.target.value })} className="h-9 border border-slate-200 rounded-md px-2 bg-white">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </div>
            <textarea required rows={3} placeholder="How can we help?" value={portalForm.description} onChange={(e) => setPortalForm({ ...portalForm, description: e.target.value })} className="w-full border border-slate-200 rounded-md p-2" />
            <Button type="submit" size="sm" className="w-full">Submit Ticket</Button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-4 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Track Ticket Status & Rate Resolutions</h2>
            <div className="space-y-2 max-h-[60vh] overflow-y-auto">
              {tickets.map((t) => (
                <div key={t._id} className="p-3 border border-slate-200 rounded-lg text-xs space-y-1.5">
                  <div className="flex justify-between items-center">
                    <span className="font-mono text-slate-500">{t.ticketNumber} · {t.customerName}</span>
                    <span className={`px-2 py-0.5 rounded border text-[10px] ${STATUS_BADGE[t.status] || ""}`}>{t.status}</span>
                  </div>
                  <div className="font-medium text-slate-900">{t.subject}</div>
                  {t.status === "RESOLVED" && !t.feedbackRating && (
                    <div className="pt-1">
                      {ratingTarget === t._id ? (
                        <div className="flex flex-wrap items-center gap-2 bg-slate-50 p-2 rounded">
                          <select value={ratingVal} onChange={(e) => setRatingVal(Number(e.target.value))} className="h-7 border rounded px-1">
                            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} ★</option>)}
                          </select>
                          <Input placeholder="Optional feedback..." value={ratingComment} onChange={(e) => setRatingComment(e.target.value)} className="h-7 flex-1 text-xs" />
                          <Button size="sm" className="h-7 text-[11px]" onClick={() => submitRating(t._id)}>Submit</Button>
                        </div>
                      ) : (
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => setRatingTarget(t._id)}>
                          <Star className="h-3 w-3 mr-1 text-amber-500" /> Rate Resolution
                        </Button>
                      )}
                    </div>
                  )}
                  {t.feedbackRating && (
                    <div className="text-amber-600 text-[11px]">Rated: {"★".repeat(t.feedbackRating)}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-3 flex items-center gap-2">
            <Search className="h-4 w-4 text-slate-400" />
            <Input value={kbSearch} onChange={(e) => setKbSearch(e.target.value)} placeholder="Search Knowledge Base articles & FAQs..." className="border-0 shadow-none focus-visible:ring-0 text-xs" />
          </div>

          <form onSubmit={createKbArticle} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2.5 text-xs">
            <div className="font-semibold text-slate-900">Publish New KB Article / FAQ</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <Input required placeholder="Article Title *" value={kbForm.title} onChange={(e) => setKbForm({ ...kbForm, title: e.target.value })} />
              <Input placeholder="Category" value={kbForm.category} onChange={(e) => setKbForm({ ...kbForm, category: e.target.value })} />
              <Input placeholder="Short Summary" value={kbForm.summary} onChange={(e) => setKbForm({ ...kbForm, summary: e.target.value })} />
            </div>
            <textarea required rows={3} placeholder="Article content / FAQ answer..." value={kbForm.content} onChange={(e) => setKbForm({ ...kbForm, content: e.target.value })} className="w-full border border-slate-200 rounded-md p-2" />
            <Button type="submit" size="sm"><Plus className="h-3.5 w-3.5 mr-1" /> Publish Article</Button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {articles.map((a) => (
              <div key={a._id} className="bg-white border border-slate-200 rounded-lg p-4 space-y-2 text-xs">
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">{a.category}</span>
                    <h3 className="text-sm font-semibold text-slate-900 mt-1">{a.title}</h3>
                  </div>
                  <button onClick={() => deleteKb(a._id)} className="text-red-500 hover:text-red-700"><Trash2 className="h-3.5 w-3.5" /></button>
                </div>
                {a.summary && <p className="text-slate-500">{a.summary}</p>}
                <p className="text-slate-700 whitespace-pre-wrap">{a.content}</p>
                <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
                  <span>{a.views} views · By {a.authorName}</span>
                  <div className="flex items-center gap-2">
                    <button onClick={() => voteKb(a._id, "yes")} className="inline-flex items-center gap-1 hover:text-emerald-600">
                      <ThumbsUp className="h-3 w-3" /> {a.helpfulYes}
                    </button>
                    <button onClick={() => voteKb(a._id, "no")} className="inline-flex items-center gap-1 hover:text-red-600">
                      <ThumbsDown className="h-3 w-3" /> {a.helpfulNo}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
