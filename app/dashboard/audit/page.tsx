"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Download, FileSearch } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DataTable } from "@/components/ui/data-table";
import { DataTableColumnHeader } from "@/components/ui/data-table-column-header";
import { useDataTable } from "@/hooks/use-data-table";

interface AuditRow {
  _id: string;
  actorEmail: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  decision: "ALLOW" | "DENY";
  reason: string;
  correlationId: string;
  ip?: string;
  createdAt: string;
}

export default function AuditLogsPage() {
  const [decisionFilter, setDecisionFilter] = useState<string>("ALL");
  const [selectedEvent, setSelectedEvent] = useState<AuditRow | null>(null);

  const {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    apiParams,
  } = useDataTable({
    storageKey: "novacrm-audit-table",
    initialPageSize: 20,
  });

  const { data, isLoading } = useQuery({
    queryKey: ["audit-logs", apiParams, decisionFilter],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        decision: decisionFilter === "ALL" ? "" : decisionFilter,
      });
      const res = await fetch(`/api/v1/audit?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load audit logs");
      return (await res.json()) as {
        data: AuditRow[];
        meta: { total: number };
      };
    },
  });

  const handleExportCsv = () => {
    const rows = data?.data ?? [];
    if (rows.length === 0) {
      toast.error("No audit events to export");
      return;
    }
    const header = "Timestamp,Actor,Action,Resource,Decision,Reason,CorrelationId\n";
    const body = rows
      .map(
        (r) =>
          `"${r.createdAt}","${r.actorEmail}","${r.action}","${r.resourceType}","${r.decision}","${r.reason.replace(/"/g, '""')}","${r.correlationId}"`
      )
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-logs-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} audit events`);
  };

  const columns = useMemo<ColumnDef<AuditRow>[]>(
    () => [
      {
        accessorKey: "createdAt",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Timestamp" />
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-600">
            {new Date(row.original.createdAt).toLocaleString()}
          </span>
        ),
      },
      {
        accessorKey: "actorEmail",
        header: ({ column }) => (
          <DataTableColumnHeader column={column} title="Actor" />
        ),
        cell: ({ row }) => (
          <span className="text-xs font-semibold text-slate-800">
            {row.original.actorEmail || "system"}
          </span>
        ),
      },
      {
        accessorKey: "action",
        header: "Action",
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-700">
            {row.original.action} &middot; {row.original.resourceType}
          </span>
        ),
      },
      {
        accessorKey: "decision",
        header: "Decision",
        cell: ({ row }) => (
          <Badge
            variant="outline"
            className={
              row.original.decision === "ALLOW"
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-red-50 text-red-700 border-red-200"
            }
          >
            {row.original.decision}
          </Badge>
        ),
      },
      {
        accessorKey: "reason",
        header: "Reason",
        cell: ({ row }) => (
          <span className="text-xs text-slate-600">{row.original.reason}</span>
        ),
      },
      {
        accessorKey: "correlationId",
        header: "Correlation ID",
        cell: ({ row }) => (
          <span className="font-mono text-[11px] text-slate-400">
            {row.original.correlationId.slice(0, 8)}
          </span>
        ),
      },
    ],
    []
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <FileSearch className="h-5 w-5 text-[#2874f0]" />
            Immutable Audit Logs
          </h1>
          <p className="text-sm text-slate-500">
            Append-only log of logins, API policy decisions, and denied access
            attempts.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start">
          <div className="bg-slate-100 p-1 rounded-lg inline-flex gap-1">
            {["ALL", "ALLOW", "DENY"].map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setDecisionFilter(tab)}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  decisionFilter === tab
                    ? "bg-white text-slate-900 shadow-2xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            className="h-9 border-slate-200 bg-white text-xs font-semibold"
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Export CSV
          </Button>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        totalCount={data?.meta?.total ?? 0}
        pagination={pagination}
        onPaginationChange={setPagination}
        sorting={sorting}
        onSortingChange={setSorting}
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search actor, action, reason, correlationId..."
        isLoading={isLoading}
        ariaLabel="Immutable audit logs table"
        onRowClick={(row) => setSelectedEvent(row)}
      />

      <Sheet
        open={Boolean(selectedEvent)}
        onOpenChange={(open) => {
          if (!open) setSelectedEvent(null);
        }}
      >
        <SheetContent className="sm:max-w-xl p-6 overflow-y-auto bg-white">
          {selectedEvent && (
            <div className="space-y-4">
              <SheetHeader className="text-left p-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-400">
                    {selectedEvent.correlationId}
                  </span>
                  <Badge
                    variant="outline"
                    className={
                      selectedEvent.decision === "ALLOW"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-red-50 text-red-700"
                    }
                  >
                    {selectedEvent.decision}
                  </Badge>
                </div>
                <SheetTitle className="text-lg font-bold text-slate-900">
                  {selectedEvent.action} &middot; {selectedEvent.resourceType}
                </SheetTitle>
                <SheetDescription className="text-xs text-slate-500">
                  {new Date(selectedEvent.createdAt).toLocaleString()}
                </SheetDescription>
              </SheetHeader>

              <Separator />

              <div className="space-y-3 text-sm">
                <div>
                  <p className="text-xs font-semibold text-slate-500">Actor</p>
                  <p className="font-mono text-slate-900">
                    {selectedEvent.actorEmail || "system"}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-500">Reason</p>
                  <p className="text-slate-800">{selectedEvent.reason}</p>
                </div>
                {selectedEvent.ip && (
                  <div>
                    <p className="text-xs font-semibold text-slate-500">
                      IP Address
                    </p>
                    <p className="font-mono text-slate-800">
                      {selectedEvent.ip}
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
