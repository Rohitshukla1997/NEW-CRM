"use client";

import {
  flexRender,
  getCoreRowModel,
  useReactTable,
  type ColumnDef,
  type OnChangeFn,
  type PaginationState,
  type SortingState,
  type VisibilityState,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { RotateCcw, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  DataTablePagination,
  PAGE_SIZE_ALL,
} from "@/components/ui/data-table-pagination";
import { DataTableViewOptions } from "@/components/ui/data-table-view-options";

interface DataTableProps<TData, TValue> {
  columns: ColumnDef<TData, TValue>[];
  data: TData[];
  totalCount?: number;
  pageCount?: number;
  pagination: PaginationState;
  onPaginationChange: OnChangeFn<PaginationState>;
  sorting: SortingState;
  onSortingChange: OnChangeFn<SortingState>;
  search?: string;
  onSearchChange?: (value: string) => void;
  searchPlaceholder?: string;
  isLoading?: boolean;
  toolbarActions?: ReactNode;
  ariaLabel?: string;
  onRowClick?: (row: TData) => void;
  /** Draw vertical borders between cells (grid look). Default true. */
  bordered?: boolean;
  /** Let users drag header edges to resize columns (Excel-style). Default true. */
  resizable?: boolean;
  /** When set, column widths are remembered in localStorage under this key. */
  storageKey?: string;
  /** Offer "All" in rows-per-page (requested as limit = meta.total). */
  allowAllRows?: boolean;
  /** Rows-per-page choices. Defaults to 10, 20, 30, 50. */
  pageSizes?: number[];
  /**
   * Render only the rows in view. The body scrolls inside the table (header
   * stays pinned) up to `maxHeight`; worth turning on for large pages.
   */
  virtualized?: boolean;
  /** Height cap of the scrolling body when virtualized. Default "70vh". */
  maxHeight?: string | number;
  /** Estimated row height in px when virtualized; rows are measured after render. */
  estimatedRowHeight?: number;
}

type ColumnWidths = Record<string, number>;

const MIN_COLUMN_WIDTH = 60;
const FALLBACK_COLUMN_WIDTH = 150;
const KEYBOARD_STEP = 10;
const WIDTHS_EVENT = "novacrm:column-widths";

function subscribeToWidths(callback: () => void) {
  window.addEventListener(WIDTHS_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(WIDTHS_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}

function parseWidths(raw: string | null): ColumnWidths {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: ColumnWidths = {};
    for (const [id, value] of Object.entries(parsed)) {
      if (typeof value === "number" && value >= MIN_COLUMN_WIDTH) out[id] = value;
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * Column widths: a live draft while dragging, committed to localStorage
 * (when a key is given) on release. Read through useSyncExternalStore so the
 * server render and first client render agree (both start at auto widths).
 */
function useColumnWidths(storageKey?: string) {
  const key = storageKey ? `${storageKey}:column-widths` : null;
  const stored = useSyncExternalStore(
    subscribeToWidths,
    () => (key ? localStorage.getItem(key) : null),
    () => null
  );
  const storedWidths = useMemo(() => parseWidths(stored), [stored]);
  const [draft, setDraft] = useState<ColumnWidths | null>(null);

  const commit = useCallback(
    (next: ColumnWidths) => {
      if (!key) {
        setDraft(next);
        return;
      }
      try {
        if (Object.keys(next).length === 0) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify(next));
      } catch {
        // Storage full or blocked: keep the widths for this session only.
        setDraft(next);
        return;
      }
      setDraft(null);
      window.dispatchEvent(new Event(WIDTHS_EVENT));
    },
    [key]
  );

  return { widths: draft ?? storedWidths, setDraft, commit };
}

export function DataTable<TData, TValue>({
  columns,
  data,
  totalCount,
  pageCount,
  pagination,
  onPaginationChange,
  sorting,
  onSortingChange,
  search,
  onSearchChange,
  searchPlaceholder = "Search records...",
  isLoading = false,
  toolbarActions,
  ariaLabel = "CRM records table",
  onRowClick,
  bordered = true,
  resizable = true,
  storageKey,
  allowAllRows = false,
  pageSizes,
  virtualized = false,
  maxHeight = "70vh",
  estimatedRowHeight = 53,
}: DataTableProps<TData, TValue>) {
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>({});
  const { widths, setDraft, commit } = useColumnWidths(storageKey);
  const tableRef = useRef<HTMLTableElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const resolvedPageCount =
    pageCount ??
    (pagination.pageSize === PAGE_SIZE_ALL
      ? 1
      : totalCount !== undefined
      ? Math.max(1, Math.ceil(totalCount / pagination.pageSize))
      : 1);

  const table = useReactTable({
    data,
    columns,
    pageCount: resolvedPageCount,
    state: {
      pagination,
      sorting,
      columnVisibility,
    },
    manualPagination: true,
    manualSorting: true,
    onPaginationChange,
    onSortingChange,
    onColumnVisibilityChange: setColumnVisibility,
    getCoreRowModel: getCoreRowModel(),
  });

  const rows = table.getRowModel().rows;
  const virtualizer = useVirtualizer({
    count: virtualized && !isLoading ? rows.length : 0,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimatedRowHeight,
    overscan: 10,
    getItemKey: (index) => rows[index]?.id ?? index,
  });
  const virtualRows = virtualizer.getVirtualItems();
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0;
  const paddingBottom =
    virtualRows.length > 0
      ? virtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0;
  const renderedRows = virtualized
    ? virtualRows.map((v) => ({ row: rows[v.index], index: v.index }))
    : rows.map((row, index) => ({ row, index }));

  // A new page of data starts at the top of the scrolling body.
  useEffect(() => {
    if (virtualized && scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [virtualized, data]);

  const visibleColumnIds = table.getVisibleLeafColumns().map((c) => c.id);
  // Until the user resizes something, the table keeps its natural auto layout.
  const isSized = resizable && Object.keys(widths).length > 0;
  const widthOf = (id: string) => widths[id] ?? FALLBACK_COLUMN_WIDTH;
  const totalWidth = visibleColumnIds.reduce((sum, id) => sum + widthOf(id), 0);

  /** Current on-screen width of every visible header, keyed by column id. */
  const measureHeaders = (): ColumnWidths => {
    const measured: ColumnWidths = {};
    tableRef.current
      ?.querySelectorAll<HTMLTableCellElement>("thead th[data-column-id]")
      .forEach((th) => {
        measured[th.dataset.columnId!] = Math.round(th.getBoundingClientRect().width);
      });
    return measured;
  };

  /** Freeze every column at its current width so one column can change alone. */
  const baseWidths = (): ColumnWidths => ({ ...measureHeaders(), ...widths });

  const startResize = (
    event: ReactPointerEvent<HTMLDivElement>,
    columnId: string
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();

    const base = baseWidths();
    const startX = event.clientX;
    const startWidth = base[columnId] ?? FALLBACK_COLUMN_WIDTH;
    let latest = base;
    setDraft(base);

    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    const onMove = (e: PointerEvent) => {
      const next = Math.max(
        MIN_COLUMN_WIDTH,
        Math.round(startWidth + e.clientX - startX)
      );
      latest = { ...latest, [columnId]: next };
      setDraft(latest);
    };
    const onEnd = () => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onEnd);
      handle.removeEventListener("pointercancel", onEnd);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      commit(latest);
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
  };

  /** Excel-style double-click: fit the column to its widest content. */
  const autoFit = (columnId: string) => {
    const root = tableRef.current;
    if (!root) return;
    let widest = MIN_COLUMN_WIDTH;
    root
      .querySelectorAll<HTMLElement>(`[data-column-id="${CSS.escape(columnId)}"]`)
      .forEach((cell) => {
        const content = cell.querySelector<HTMLElement>("[data-cell-content]");
        if (!content) return;
        const style = getComputedStyle(cell);
        const padding =
          parseFloat(style.paddingLeft) +
          parseFloat(style.paddingRight) +
          parseFloat(style.borderRightWidth || "0");
        const previous = content.style.width;
        content.style.width = "max-content";
        const needed = content.getBoundingClientRect().width + padding;
        content.style.width = previous;
        widest = Math.max(widest, Math.ceil(needed) + 12);
      });
    commit({ ...baseWidths(), [columnId]: widest });
  };

  const nudge = (event: ReactKeyboardEvent<HTMLDivElement>, columnId: string) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    const base = baseWidths();
    const delta = event.key === "ArrowRight" ? KEYBOARD_STEP : -KEYBOARD_STEP;
    commit({
      ...base,
      [columnId]: Math.max(
        MIN_COLUMN_WIDTH,
        (base[columnId] ?? FALLBACK_COLUMN_WIDTH) + delta
      ),
    });
  };

  const cellBorder = bordered
    ? " border-r border-slate-200 last:border-r-0"
    : "";
  const sizedCell = isSized ? " overflow-hidden text-ellipsis" : "";

  return (
    <div className="bg-white border border-slate-200/80 shadow-2xs rounded-xl overflow-hidden">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 border-b border-slate-100">
        {onSearchChange ? (
          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <Input
              value={search ?? ""}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={searchPlaceholder}
              enterKeyHint="search"
              className="pl-9 h-9 bg-slate-50/70 border-slate-200 text-sm"
            />
          </div>
        ) : (
          <div />
        )}

        <div className="flex items-center gap-2 self-end sm:self-auto">
          {toolbarActions}
          {isSized && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => commit({})}
              className="h-9 text-xs"
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset widths
            </Button>
          )}
          <DataTableViewOptions table={table} />
        </div>
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        role="region"
        aria-label={ariaLabel}
        style={virtualized ? { maxHeight } : undefined}
        className={`focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2874f0] ${
          virtualized
            ? // One scroller for both axes, so the sticky header pins to it.
              "overflow-auto [&>[data-slot=table-container]]:overflow-visible"
            : "overflow-x-auto"
        }`}
      >
        <Table
          ref={tableRef}
          style={
            isSized
              ? { tableLayout: "fixed", width: totalWidth, minWidth: totalWidth }
              : undefined
          }
        >
          <TableHeader
            className={`${
              virtualized ? "sticky top-0 z-20 bg-slate-50 shadow-[0_1px_0_0_var(--color-slate-200)]" : "bg-slate-50/80"
            }${bordered ? " [&_tr]:border-slate-200" : ""}`}
          >
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id} className="hover:bg-transparent">
                {headerGroup.headers.map((header) => {
                  const columnId = header.column.id;
                  const label =
                    typeof header.column.columnDef.header === "string"
                      ? header.column.columnDef.header
                      : columnId;
                  return (
                    <TableHead
                      key={header.id}
                      data-column-id={columnId}
                      style={isSized ? { width: widthOf(columnId) } : undefined}
                      className={`relative whitespace-nowrap${cellBorder}${sizedCell}`}
                    >
                      <div data-cell-content className="min-w-0">
                        {header.isPlaceholder
                          ? null
                          : flexRender(
                              header.column.columnDef.header,
                              header.getContext()
                            )}
                      </div>
                      {resizable && (
                        <div
                          role="separator"
                          aria-orientation="vertical"
                          aria-label={`Resize ${label} column`}
                          aria-valuenow={isSized ? widthOf(columnId) : undefined}
                          aria-valuemin={MIN_COLUMN_WIDTH}
                          tabIndex={0}
                          title="Drag to resize, double-click to fit"
                          onPointerDown={(e) => startResize(e, columnId)}
                          onDoubleClick={() => autoFit(columnId)}
                          onKeyDown={(e) => nudge(e, columnId)}
                          onClick={(e) => e.stopPropagation()}
                          className="group/resize absolute right-0 top-0 z-10 flex h-full w-2 cursor-col-resize touch-none select-none justify-center focus:outline-none"
                        >
                          <span className="h-full w-0.5 bg-transparent group-focus-visible/resize:bg-[#2874f0]" />
                        </div>
                      )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {isLoading ? (
              Array.from({
                length:
                  pagination.pageSize === PAGE_SIZE_ALL
                    ? 6
                    : Math.min(pagination.pageSize, 6),
              }).map(
                (_, idx) => (
                  <TableRow key={`skeleton-${idx}`}>
                    {visibleColumnIds.map((columnId) => (
                      <TableCell
                        key={`skeleton-cell-${idx}-${columnId}`}
                        className={`${cellBorder}${sizedCell}`.trim()}
                      >
                        <Skeleton className="h-4 w-full max-w-[140px]" />
                      </TableCell>
                    ))}
                  </TableRow>
                )
              )
            ) : rows.length > 0 ? (
              <>
              {virtualized && paddingTop > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={visibleColumnIds.length} style={{ height: paddingTop, padding: 0 }} />
                </tr>
              )}
              {renderedRows.map(({ row, index }) => (
                <TableRow
                  key={row.id}
                  data-index={index}
                  ref={virtualized ? virtualizer.measureElement : undefined}
                  onClick={() => onRowClick?.(row.original)}
                  className={
                    onRowClick
                      ? "cursor-pointer hover:bg-slate-50/90 transition-colors"
                      : "hover:bg-slate-50/60 transition-colors"
                  }
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell
                      key={cell.id}
                      data-column-id={cell.column.id}
                      className={`whitespace-nowrap${cellBorder}${sizedCell}`}
                    >
                      <div data-cell-content className="min-w-0">
                        {flexRender(
                          cell.column.columnDef.cell,
                          cell.getContext()
                        )}
                      </div>
                    </TableCell>
                  ))}
                </TableRow>
              ))}
              {virtualized && paddingBottom > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={visibleColumnIds.length} style={{ height: paddingBottom, padding: 0 }} />
                </tr>
              )}
              </>
            ) : (
              <TableRow>
                <TableCell
                  colSpan={visibleColumnIds.length || columns.length}
                  className="h-28 text-center text-sm text-slate-500"
                >
                  No matching records found.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <DataTablePagination
        table={table}
        totalCount={totalCount}
        allowAllRows={allowAllRows}
        pageSizes={pageSizes}
        onPageSizeChange={(nextSize) =>
          onPaginationChange({ pageIndex: 0, pageSize: nextSize })
        }
      />
    </div>
  );
}
