"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  DollarSign,
  TrendingUp,
  Wallet,
  Receipt,
  Download,
  Trophy,
  GitBranch,
  Building2,
  Filter,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

interface ExecutiveData {
  summary: {
    totalBookedSales: number;
    totalInvoicedRevenue: number;
    totalCashCollected: number;
    totalApprovedExpenses: number;
    netProfitLoss: number;
    netCashPosition: number;
    leadsCaptured: number;
    conversionRate: number;
    tasksTotal: number;
    tasksCompleted: number;
  };
  totalsByCategory: {
    SOCIAL: { booked: number; invoiced: number; cash: number; orders: number };
    SHOPPING: { booked: number; invoiced: number; cash: number; orders: number };
    MANUAL: { booked: number; invoiced: number; cash: number; orders: number };
    SAAS_AMC: { booked: number; invoiced: number; cash: number; orders: number };
  };
  channels: {
    _id: string;
    category: string;
    channelName: string;
    ordersCount: number;
    bookedSales: number;
    invoicedRevenue: number;
    cashCollected: number;
    marketplaceFees: number;
    branchName: string;
  }[];
  github: {
    _id: string;
    employeeName: string;
    githubUsername: string;
    repo: string;
    commitsPushed: number;
    linesAdded: number;
    linesDeleted: number;
    prsMerged: number;
    reviewsCompleted: number;
    sprintTasksClosed: number;
    ciPassRate: number;
  }[];
  funnel: Record<string, number>;
  staffRanking: {
    id: string;
    name: string;
    roleTitle: string;
    department: string;
    salesClosed: number;
    tasksCompleted: number;
    commits: number;
    prsMerged: number;
    score: number;
  }[];
  branchMatrix: {
    branch: string;
    orders: number;
    revenue: number;
    expenses: number;
    netPnl: number;
  }[];
}

function fmt(n: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n);
}

export function ExecutiveDashboard() {
  const [isExporting, setIsExporting] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["executive-dashboard"],
    queryFn: async () => {
      const res = await fetch("/api/v1/dashboards/executive");
      if (!res.ok) throw new Error("Failed to load executive dashboard");
      const json = (await res.json()) as { data: ExecutiveData };
      return json.data;
    },
  });

  const handleExportPdf = async () => {
    setIsExporting(true);
    try {
      const res = await fetch("/api/v1/dashboards/executive/export", {
        method: "POST",
      });
      if (!res.ok) {
        toast.error("Export permission denied");
        return;
      }
      const payload = (await res.json()) as {
        exportedBy: string;
        exportedAt: string;
        correlationId: string;
        data: ExecutiveData;
      };

      const doc = new jsPDF();
      const s = payload.data.summary;

      doc.setFontSize(16);
      doc.text("NovaCRM — Executive Revenue & Operations Report", 14, 18);
      doc.setFontSize(9);
      doc.setTextColor(100);
      doc.text(
        `Exported by: ${payload.exportedBy} | Date: ${new Date(payload.exportedAt).toLocaleString()} | Audit ID: ${payload.correlationId}`,
        14,
        25
      );

      autoTable(doc, {
        startY: 32,
        theme: "grid",
        headStyles: { fillColor: [30, 35, 48] },
        head: [["Metric", "Amount / Value"]],
        body: [
          ["Booked Sales (All Channels)", fmt(s.totalBookedSales)],
          ["Invoiced / Recognized Revenue", fmt(s.totalInvoicedRevenue)],
          ["Cash Collected", fmt(s.totalCashCollected)],
          ["Approved Expenses + Marketplace Fees", fmt(s.totalApprovedExpenses)],
          ["Net Profit / Loss (P&L)", fmt(s.netProfitLoss)],
          ["Net Cash Position", fmt(s.netCashPosition)],
          ["Leads Captured / Conversion", `${s.leadsCaptured} (${s.conversionRate}%)`],
        ],
      });

      autoTable(doc, {
        startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
        theme: "grid",
        headStyles: { fillColor: [30, 35, 48] },
        head: [["Channel", "Category", "Orders", "Invoiced Revenue", "Cash Collected"]],
        body: payload.data.channels.map((c) => [
          c.channelName,
          c.category,
          String(c.ordersCount),
          fmt(c.invoicedRevenue),
          fmt(c.cashCollected),
        ]),
      });

      autoTable(doc, {
        startY: (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8,
        theme: "grid",
        headStyles: { fillColor: [30, 35, 48] },
        head: [["Staff", "Department", "Sales Closed", "Tasks", "GitHub Commits", "Score"]],
        body: payload.data.staffRanking.slice(0, 8).map((r) => [
          r.name,
          r.department,
          fmt(r.salesClosed),
          String(r.tasksCompleted),
          String(r.commits),
          String(r.score),
        ]),
      });

      doc.save(`executive-report-${new Date().toISOString().slice(0, 10)}.pdf`);
      toast.success("Board-ready PDF exported", {
        description: `Audit correlationId: ${payload.correlationId.slice(0, 8)}`,
      });
    } catch {
      toast.error("Failed to generate PDF");
    } finally {
      setIsExporting(false);
    }
  };

  if (isLoading || !data) {
    return (
      <div className="p-4 text-sm text-slate-500">
        Loading unified executive analytics...
      </div>
    );
  }

  const { summary, totalsByCategory, channels, github, funnel, staffRanking, branchMatrix } =
    data;

  const kpis = [
    {
      label: "Booked Sales",
      value: fmt(summary.totalBookedSales),
      sub: "Social + Shopping + Manual + SaaS",
      icon: DollarSign,
      badge: "bg-blue-50 text-[#2874f0]",
    },
    {
      label: "Invoiced Revenue",
      value: fmt(summary.totalInvoicedRevenue),
      sub: "Recognized revenue",
      icon: TrendingUp,
      badge: "bg-emerald-50 text-emerald-600",
    },
    {
      label: "Cash Collected",
      value: fmt(summary.totalCashCollected),
      sub: `Net cash: ${fmt(summary.netCashPosition)}`,
      icon: Wallet,
      badge: "bg-purple-50 text-purple-600",
    },
    {
      label: "Expenses & Net P&L",
      value: fmt(summary.netProfitLoss),
      sub: `Expenses: ${fmt(summary.totalApprovedExpenses)}`,
      icon: Receipt,
      badge: "bg-amber-50 text-amber-600",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
            Director &amp; CEO Executive Command Center
          </h1>
          <p className="text-sm text-slate-500">
            Unified revenue (Social + Shopping + Manual), P&amp;L, staff
            rankings, GitHub delivery &amp; lead funnel.
          </p>
        </div>

        <Button
          type="button"
          onClick={handleExportPdf}
          disabled={isExporting}
          className="h-9 bg-[#1e2330] hover:bg-[#2a3142] text-white text-xs font-semibold rounded-lg self-start"
        >
          <Download className="mr-1.5 h-3.5 w-3.5" />
          {isExporting ? "Exporting PDF..." : "Export Executive PDF"}
        </Button>
      </div>

      {/* Top Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div
              key={k.label}
              className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 flex items-start justify-between gap-3"
            >
              <div className="space-y-1">
                <p className="text-xs font-semibold text-slate-500">{k.label}</p>
                <p className="font-mono text-2xl font-bold tracking-tight text-slate-900">
                  {k.value}
                </p>
                <p className="text-xs text-slate-500">{k.sub}</p>
              </div>
              <div className={`p-1.5 rounded-lg ${k.badge}`}>
                <Icon className="h-4 w-4" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Total Revenue Rollup: Social + Shopping + Manual + SaaS */}
      <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">
            Total Revenue Breakdown (Social + Shopping Platforms + Manual Sales)
          </h2>
          <Badge variant="outline" className="font-mono text-xs font-bold">
            Total Invoiced: {fmt(summary.totalInvoicedRevenue)}
          </Badge>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { title: "Social Platforms", sub: "Meta FB/IG, WhatsApp, Google", data: totalsByCategory.SOCIAL },
            { title: "Shopping Platforms", sub: "Amazon, Flipkart, Shopify", data: totalsByCategory.SHOPPING },
            { title: "Manual & Direct Sales", sub: "ManualInvoice & Direct B2B", data: totalsByCategory.MANUAL },
            { title: "SaaS & AMC Renewals", sub: "GPS / Software Subscriptions", data: totalsByCategory.SAAS_AMC },
          ].map((cat) => (
            <div
              key={cat.title}
              className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 space-y-1"
            >
              <p className="text-xs font-bold text-slate-800">{cat.title}</p>
              <p className="text-[11px] text-slate-500">{cat.sub}</p>
              <p className="font-mono text-lg font-bold text-slate-900 pt-1">
                {fmt(cat.data.invoiced)}
              </p>
              <p className="font-mono text-[11px] text-slate-500">
                {cat.data.orders} orders &middot; Cash {fmt(cat.data.cash)}
              </p>
            </div>
          ))}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 font-semibold">Channel</th>
                <th className="py-2 font-semibold">Category</th>
                <th className="py-2 font-semibold">Branch</th>
                <th className="py-2 font-semibold text-right">Orders</th>
                <th className="py-2 font-semibold text-right">Booked</th>
                <th className="py-2 font-semibold text-right">Invoiced</th>
                <th className="py-2 font-semibold text-right">Cash Collected</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {channels.map((c) => (
                <tr key={c._id}>
                  <td className="py-2 font-semibold text-slate-900">{c.channelName}</td>
                  <td className="py-2 font-mono text-slate-600">{c.category}</td>
                  <td className="py-2 text-slate-600">{c.branchName}</td>
                  <td className="py-2 font-mono text-right">{c.ordersCount}</td>
                  <td className="py-2 font-mono text-right">{fmt(c.bookedSales)}</td>
                  <td className="py-2 font-mono text-right font-semibold text-slate-900">
                    {fmt(c.invoicedRevenue)}
                  </td>
                  <td className="py-2 font-mono text-right text-emerald-700">
                    {fmt(c.cashCollected)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Staff Ranking & GitHub Tech Delivery */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Staff Ranking */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-amber-500" />
            <h2 className="text-sm font-bold text-slate-900">
              Staff Ranking &amp; Performance Leaderboard
            </h2>
          </div>
          <div className="space-y-2">
            {staffRanking.slice(0, 6).map((staff, idx) => (
              <div
                key={staff.id}
                className="flex items-center justify-between rounded-lg border border-slate-200/80 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono font-bold text-slate-400 w-5">
                    #{idx + 1}
                  </span>
                  <div>
                    <p className="font-semibold text-slate-900">{staff.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {staff.roleTitle} &middot; {staff.department}
                    </p>
                  </div>
                </div>
                <div className="text-right font-mono">
                  <p className="font-bold text-slate-900">
                    Score {staff.score}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {staff.department === "ENGINEERING"
                      ? `${staff.commits} commits · ${staff.prsMerged} PRs`
                      : `${fmt(staff.salesClosed)} sales · ${staff.tasksCompleted} tasks`}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* GitHub Tech Staff Delivery */}
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              Engineering &amp; GitHub Code Delivery
            </h2>
          </div>
          <div className="space-y-2.5">
            {github.map((g) => (
              <div
                key={g._id}
                className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3 space-y-1.5 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <p className="font-bold text-slate-900">{g.employeeName}</p>
                    <p className="font-mono text-[11px] text-slate-500">
                      @{g.githubUsername} &middot; {g.repo}
                    </p>
                  </div>
                  <Badge variant="outline" className="bg-emerald-50 text-emerald-700">
                    CI {g.ciPassRate}%
                  </Badge>
                </div>
                <Separator />
                <div className="grid grid-cols-4 gap-2 font-mono text-[11px] text-slate-700 pt-1">
                  <div>
                    <span className="text-slate-400 block">Commits</span>
                    <span className="font-bold">{g.commitsPushed}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">PRs Merged</span>
                    <span className="font-bold">{g.prsMerged}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Lines +/-</span>
                    <span className="font-bold">
                      +{g.linesAdded}/-{g.linesDeleted}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Tasks</span>
                    <span className="font-bold">{g.sprintTasksClosed}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Lead Conversion Funnel & Branch Performance Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-purple-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Lead Conversion Funnel
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold text-emerald-700">
              {summary.conversionRate}% Win Rate
            </span>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {(["New", "Qualified", "Proposal", "Won", "Lost"] as const).map(
              (stage) => (
                <div
                  key={stage}
                  className="rounded-lg border border-slate-200 p-2.5 text-center"
                >
                  <p className="text-[11px] font-semibold text-slate-500">
                    {stage}
                  </p>
                  <p className="mt-1 font-mono text-lg font-bold text-slate-900">
                    {funnel[stage] ?? 0}
                  </p>
                </div>
              )
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#2874f0]" />
            <h2 className="text-sm font-bold text-slate-900">
              Branch Performance Matrix
            </h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-1.5 font-semibold">Branch</th>
                  <th className="py-1.5 font-semibold text-right">Orders</th>
                  <th className="py-1.5 font-semibold text-right">Revenue</th>
                  <th className="py-1.5 font-semibold text-right">Expenses</th>
                  <th className="py-1.5 font-semibold text-right">Net P&amp;L</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {branchMatrix.map((b) => (
                  <tr key={b.branch}>
                    <td className="py-1.5 font-semibold text-slate-900">{b.branch}</td>
                    <td className="py-1.5 font-mono text-right">{b.orders}</td>
                    <td className="py-1.5 font-mono text-right">{fmt(b.revenue)}</td>
                    <td className="py-1.5 font-mono text-right">{fmt(b.expenses)}</td>
                    <td className="py-1.5 font-mono text-right font-bold text-emerald-700">
                      {fmt(b.netPnl)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
