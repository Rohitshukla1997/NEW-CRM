"use client";

import type { Table } from "@tanstack/react-table";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/**
 * Marker page size meaning "All rows". It is never sent to an API:
 * useDataTable turns it into the latest known total (meta.total).
 */
export const PAGE_SIZE_ALL = -1;

const PAGE_SIZES = [10, 20, 30, 50];

interface DataTablePaginationProps<TData> {
  table: Table<TData>;
  totalCount?: number;
  /** Add an "All" choice to the rows-per-page menu. */
  allowAllRows?: boolean;
  /** Rows-per-page choices; defaults to PAGE_SIZES. */
  pageSizes?: number[];
  /** Direct state setter so negative sentinel PAGE_SIZE_ALL isn't clamped to 1 by TanStack. */
  onPageSizeChange?: (size: number) => void;
}

export function DataTablePagination<TData>({
  table,
  totalCount,
  allowAllRows = false,
  pageSizes = PAGE_SIZES,
  onPageSizeChange,
}: DataTablePaginationProps<TData>) {
  const sizes = allowAllRows ? [...pageSizes, PAGE_SIZE_ALL] : pageSizes;
  const sizeLabel = (size: number) =>
    size === PAGE_SIZE_ALL ? "All" : String(size);
  const pageIndex = table.getState().pagination.pageIndex;
  const pageSize = table.getState().pagination.pageSize;
  const pageCount = Math.max(table.getPageCount(), 1);
  const resolvedTotal = totalCount ?? table.getFilteredRowModel().rows.length;
  const isAll = pageSize === PAGE_SIZE_ALL;

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-2 py-3 border-t border-slate-100">
      <div className="text-xs text-slate-500 font-medium">
        Showing{" "}
        <span className="font-mono font-semibold text-slate-700">
          {resolvedTotal === 0 ? 0 : isAll ? 1 : pageIndex * pageSize + 1}
        </span>{" "}
        to{" "}
        <span className="font-mono font-semibold text-slate-700">
          {isAll
            ? resolvedTotal
            : Math.min((pageIndex + 1) * pageSize, resolvedTotal)}
        </span>{" "}
        of{" "}
        <span className="font-mono font-semibold text-slate-700">
          {resolvedTotal}
        </span>{" "}
        entries
      </div>

      <div className="flex items-center gap-4 sm:gap-6">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-slate-600">Rows</span>
          <Select
            value={`${pageSize}`}
            onValueChange={(value) => {
              const nextSize = Number(value);
              if (onPageSizeChange) {
                onPageSizeChange(nextSize);
              } else {
                table.setPageSize(nextSize);
              }
            }}
          >
            <SelectTrigger className="h-8 w-[68px] text-xs bg-white border-slate-200">
              <SelectValue>
                {(value: string) => sizeLabel(Number(value))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent side="top">
              {sizes.map((size) => (
                <SelectItem key={size} value={`${size}`} className="text-xs">
                  {sizeLabel(size)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="text-xs font-medium text-slate-700">
          Page <span className="font-mono font-semibold">{pageIndex + 1}</span>{" "}
          of <span className="font-mono font-semibold">{pageCount}</span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-slate-200"
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
            aria-label="Go to first page"
          >
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-slate-200"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            aria-label="Go to previous page"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-slate-200"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            aria-label="Go to next page"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="h-8 w-8 border-slate-200"
            onClick={() => table.setPageIndex(pageCount - 1)}
            disabled={!table.getCanNextPage()}
            aria-label="Go to last page"
          >
            <ChevronsRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
