"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import type { DateRange } from "react-day-picker";
import { Download, FileSearch, Filter, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  DataTableColumnFilter,
  type ColumnFilterOption,
} from "@/components/ui/data-table-column-filter";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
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
import { InfiniteScrollSelect } from "@/components/ui/infinite-scroll-select";
import { useDataTable } from "@/hooks/use-data-table";
import { useSessionUser } from "@/components/providers/session-user-provider";

interface AuditRow {
  _id: string;
  actorEmail: string;
  actorName?: string;
  actorTier?: string;
  actorLevel?: number | null;
  actorRoleTitle?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  decision: "ALLOW" | "DENY";
  reason: string;
  correlationId: string;
  ip?: string;
  createdAt: string;
}

interface AuditActorOption {
  _id: string;
  name: string;
  email: string;
  tier: string;
  hierarchyLevel: number;
  roleTitle: string;
  orgUnitName?: string;
  managerId?: string;
}

type AuditFilterKey = "actor" | "actionResource" | "decision" | "reason";
type AuditFilters = Partial<Record<AuditFilterKey, string[]>>;
type AuditFacets = Record<AuditFilterKey, ColumnFilterOption[]>;

const EMPTY_FACETS: AuditFacets = {
  actor: [],
  actionResource: [],
  reason: [],
  decision: [
    { value: "ALLOW", label: "ALLOW" },
    { value: "DENY", label: "DENY" },
  ],
};

const LEVEL_NAMES: Record<number, string> = {
  0: "L0 · SuperAdmin",
  1: "L1 · Director",
  2: "L2 · CEO",
  3: "L3 · C-Suite",
  4: "L4 · Dept Head",
  5: "L5 · Manager",
  6: "L6 · Team Lead",
  7: "L7 · Staff",
};

export default function AuditLogsPage() {
  const me = useSessionUser();
  // Excel-style per-column filters, applied on the server across all pages.
  const [columnFilters, setColumnFilters] = useState<AuditFilters>({});
  const [dateRange, setDateRange] = useState<DateRange | undefined>();
  const [selectedByLevel, setSelectedByLevel] = useState<Record<number, string>>({});
  const [searchByLevel, setSearchByLevel] = useState<Record<number, string>>({});
  const [selectedEvent, setSelectedEvent] = useState<AuditRow | null>(null);
  const noopFetchNext = () => {};


  const actorLevel = me?.hierarchyLevel ?? 0;

  const branchRootId = useMemo(() => {
    for (let lvl = 7; lvl >= 1; lvl--) {
      const val = selectedByLevel[lvl];
      if (val && val !== "ALL") return val;
    }
    return "";
  }, [selectedByLevel]);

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

  const resetToFirstPage = useCallback(
    () => setPagination((p) => (p.pageIndex === 0 ? p : { ...p, pageIndex: 0 })),
    [setPagination]
  );
  const setColumnFilter = useCallback(
    (key: AuditFilterKey, values: string[]) => {
      setColumnFilters((prev) => ({ ...prev, [key]: values }));
      resetToFirstPage();
    },
    [resetToFirstPage]
  );
  const decisionValues = useMemo(
    () => columnFilters.decision ?? [],
    [columnFilters.decision]
  );
  const decisionTab = decisionValues.length === 1 ? decisionValues[0] : "ALL";

  // Whole local days: from the start of the first to the end of the last.
  const dateParams = useMemo(() => {
    if (!dateRange?.from) return null;
    const start = new Date(dateRange.from);
    start.setHours(0, 0, 0, 0);
    const end = new Date(dateRange.to ?? dateRange.from);
    end.setHours(23, 59, 59, 999);
    return { from: start.toISOString(), to: end.toISOString() };
  }, [dateRange]);

  const { data, isLoading } = useQuery({
    queryKey: ["audit-logs", apiParams, columnFilters, dateParams, branchRootId],
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(apiParams.page),
        limit: String(apiParams.limit),
        search: apiParams.search,
        branchRootId,
      });
      if (apiParams.sort) qs.set("sort", apiParams.sort);
      if (apiParams.order) qs.set("order", apiParams.order);
      for (const [key, values] of Object.entries(columnFilters)) {
        for (const value of values ?? []) qs.append(key, value);
      }
      if (dateParams) {
        qs.set("from", dateParams.from);
        qs.set("to", dateParams.to);
      }
      const res = await fetch(`/api/v1/audit?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load audit logs");
      return (await res.json()) as {
        data: AuditRow[];
        meta: { total: number; totalPages: number };
        options: { actors: AuditActorOption[] };
        facets: AuditFacets;
      };
    },
    // Keep the last page (and its filter values) on screen while the next loads.
    placeholderData: (prev) => prev,
  });

  const facets = data?.facets ?? EMPTY_FACETS;

  const scopedActors = data?.options?.actors ?? [];

  const cascadeLevels = useMemo(() => {
    const levels: number[] = [];
    for (let lvl = actorLevel + 1; lvl <= 7; lvl++) {
      if (lvl === actorLevel + 1) {
        levels.push(lvl);
      } else {
        const prevSelected = selectedByLevel[lvl - 1];
        if (prevSelected && prevSelected !== "ALL") {
          levels.push(lvl);
        } else {
          break;
        }
      }
    }
    return levels;
  }, [actorLevel, selectedByLevel]);

  const getOptionsForLevel = (lvl: number) => {
    const parentId = lvl > actorLevel + 1 ? selectedByLevel[lvl - 1] : undefined;
    const q = (searchByLevel[lvl] ?? "").trim().toLowerCase();
    const matched = scopedActors
      .filter((a) => a.hierarchyLevel === lvl)
      .filter((a) => !parentId || a.managerId === parentId)
      .filter(
        (a) =>
          !q ||
          a.name.toLowerCase().includes(q) ||
          a.email.toLowerCase().includes(q) ||
          a.roleTitle.toLowerCase().includes(q) ||
          (a.orgUnitName ?? "").toLowerCase().includes(q)
      );
    return [
      { value: "ALL", label: `All ${LEVEL_NAMES[lvl] ?? `L${lvl}`}` },
      ...matched.map((a) => ({
        value: a._id,
        label: `${a.name} (${a.roleTitle}${a.orgUnitName ? ` · ${a.orgUnitName}` : ""})`,
      })),
    ];
  };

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
          <div className="flex items-center gap-1">
            <DataTableColumnHeader column={column} title="Timestamp" />
            <DateColumnFilter
              title="Timestamp"
              value={dateRange}
              onChange={(range) => {
                setDateRange(range);
                resetToFirstPage();
              }}
            />
          </div>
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
          <div className="flex items-center gap-1">
            <DataTableColumnHeader column={column} title="Actor" />
            <DataTableColumnFilter
              title="Actor"
              options={facets.actor}
              selected={columnFilters.actor ?? []}
              onChange={(v) => setColumnFilter("actor", v)}
            />
          </div>
        ),
        cell: ({ row }) => (
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-semibold text-slate-800">
                {row.original.actorName || row.original.actorEmail || "system"}
              </span>
              {row.original.actorLevel !== null &&
                row.original.actorLevel !== undefined && (
                  <Badge variant="outline" className="text-[10px] font-semibold">
                    L{row.original.actorLevel} · {row.original.actorTier}
                  </Badge>
                )}
            </div>
            {row.original.actorName && (
              <p className="text-[11px] font-mono text-slate-400">
                {row.original.actorEmail}
              </p>
            )}
          </div>
        ),
      },
      {
        accessorKey: "action",
        header: () => (
          <HeaderWithFilter title="Action">
            <DataTableColumnFilter
              title="Action"
              options={facets.actionResource}
              selected={columnFilters.actionResource ?? []}
              onChange={(v) => setColumnFilter("actionResource", v)}
            />
          </HeaderWithFilter>
        ),
        cell: ({ row }) => (
          <span className="font-mono text-xs text-slate-700">
            {row.original.action} &middot; {row.original.resourceType}
          </span>
        ),
      },
      {
        accessorKey: "decision",
        header: () => (
          <HeaderWithFilter title="Decision">
            <DataTableColumnFilter
              title="Decision"
              options={facets.decision}
              selected={decisionValues}
              onChange={(v) => setColumnFilter("decision", v)}
            />
          </HeaderWithFilter>
        ),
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
        header: () => (
          <HeaderWithFilter title="Reason">
            <DataTableColumnFilter
              title="Reason"
              options={facets.reason}
              selected={columnFilters.reason ?? []}
              onChange={(v) => setColumnFilter("reason", v)}
            />
          </HeaderWithFilter>
        ),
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
    [facets, columnFilters, dateRange, decisionValues, resetToFirstPage, setColumnFilter]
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
                onClick={() =>
                  setColumnFilter("decision", tab === "ALL" ? [] : [tab])
                }
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-colors ${
                  decisionTab === tab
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

      {/* Cascading Hierarchy Filter Bar (L1 -> L2 -> L3 -> L4 -> L5 -> L6 -> L7) */}
      {cascadeLevels.length > 0 && (
        <div className="bg-white border border-slate-200/80 rounded-xl p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-700">
              Cascading Hierarchy Filter
            </span>
            {branchRootId && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-6 px-2 text-[11px] text-slate-500 hover:text-slate-900"
                onClick={() => {
                  setSelectedByLevel({});
                  setPagination((p) => ({ ...p, pageIndex: 0 }));
                }}
              >
                <RotateCcw className="h-3 w-3 mr-1" />
                Reset
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {cascadeLevels.map((lvl) => {
              const opts = getOptionsForLevel(lvl);
              const val = selectedByLevel[lvl] ?? "ALL";
              return (
                <div key={lvl} className="space-y-1">
                  <span className="text-[11px] font-semibold text-slate-600">
                    {LEVEL_NAMES[lvl] ?? `Level ${lvl}`}
                  </span>
                  <InfiniteScrollSelect
                    value={val}
                    onChange={(nextVal) => {
                      setSelectedByLevel((prev) => {
                        const updated: Record<number, string> = {};
                        for (const [k, v] of Object.entries(prev)) {
                          if (Number(k) < lvl) updated[Number(k)] = v;
                        }
                        if (nextVal !== "ALL") updated[lvl] = nextVal;
                        return updated;
                      });
                      setPagination((p) => ({ ...p, pageIndex: 0 }));
                    }}
                    placeholder={`All ${LEVEL_NAMES[lvl] ?? `L${lvl}`}`}
                    onSearchChange={(q) =>
                      setSearchByLevel((prev) =>
                        (prev[lvl] ?? "") === q ? prev : { ...prev, [lvl]: q }
                      )
                    }
                    options={opts}
                    fetchNextPage={noopFetchNext}
                    selectedLabel={
                      opts.find((o) => o.value === val)?.label ??
                      `All ${LEVEL_NAMES[lvl] ?? `L${lvl}`}`
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={data?.data ?? []}
        totalCount={data?.meta?.total ?? 0}
        pageCount={data?.meta?.totalPages ?? 1}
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
        pageSizes={[20, 50, 100, 250, 500]}
        virtualized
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
                  <p className="font-semibold text-slate-900">
                    {selectedEvent.actorName || selectedEvent.actorEmail || "system"}
                    {selectedEvent.actorLevel !== null &&
                      selectedEvent.actorLevel !== undefined && (
                        <span className="ml-2 text-xs font-normal text-slate-500">
                          (L{selectedEvent.actorLevel} · {selectedEvent.actorTier})
                        </span>
                      )}
                  </p>
                  <p className="font-mono text-xs text-slate-500">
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

function HeaderWithFilter({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1 text-xs font-semibold text-slate-700">
      {title}
      {children}
    </div>
  );
}

/** Funnel-style header filter for a date range, matching DataTableColumnFilter. */
function DateColumnFilter({
  title,
  value,
  onChange,
}: {
  title: string;
  value: DateRange | undefined;
  onChange: (range: DateRange | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(value);
  const isActive = Boolean(value?.from);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(value);
        setOpen(next);
      }}
    >
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={isActive ? `Filter ${title} (date range set)` : `Filter ${title}`}
            className={`h-6 w-6 shrink-0 ${
              isActive
                ? "text-[#2874f0] bg-blue-50 hover:bg-blue-100"
                : "text-slate-400 hover:text-slate-700"
            }`}
          />
        }
      >
        <Filter className="h-3.5 w-3.5" fill={isActive ? "currentColor" : "none"} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0 gap-0 bg-white">
        <Calendar
          mode="range"
          selected={draft}
          onSelect={setDraft}
          numberOfMonths={2}
          disabled={{ after: new Date() }}
        />
        <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={!isActive}
            onClick={() => {
              onChange(undefined);
              setOpen(false);
            }}
            className="h-8 text-xs"
          >
            Clear filter
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!draft?.from}
            onClick={() => {
              onChange(draft);
              setOpen(false);
            }}
            className="h-8 bg-[#1e2330] text-xs text-white hover:bg-[#2a3142]"
          >
            OK
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
