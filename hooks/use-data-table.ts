"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import { PAGE_SIZE_ALL } from "@/components/ui/data-table-pagination";

export interface UseDataTableOptions {
  storageKey?: string;
  initialPageSize?: number;
  initialSorting?: SortingState;
  /** Total known before the first fetch (e.g. server-rendered meta.total). */
  initialTotal?: number;
}

export interface DataTableApiParams {
  page: number;
  limit: number;
  sort?: string;
  order?: "asc" | "desc";
  search: string;
}

export function useDataTable({
  storageKey,
  initialPageSize = 10,
  initialSorting = [],
  initialTotal = 0,
}: UseDataTableOptions = {}) {
  // Latest meta.total from the API; used as the limit when "All" is picked.
  const [knownTotal, setKnownTotal] = useState(initialTotal);
  // Only grow: a shrinking total (e.g. after a search) needs no refetch, since
  // a limit above the total still returns every row.
  const reportTotal = useCallback(
    (total: number) => setKnownTotal((prev) => (total > prev ? total : prev)),
    [],
  );
  const [hasMounted, setHasMounted] = useState(false);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: initialPageSize,
  });
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Hydrate persisted state from localStorage after mount
  useEffect(() => {
    setHasMounted(true);
    if (!storageKey) return;

    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        pageSize?: number;
        sorting?: SortingState;
        search?: string;
      };
      if (
        typeof parsed.pageSize === "number" &&
        (parsed.pageSize >= 5 || parsed.pageSize === PAGE_SIZE_ALL)
      ) {
        setPagination((prev) => ({ ...prev, pageSize: parsed.pageSize! }));
      }
      if (Array.isArray(parsed.sorting)) {
        setSorting(parsed.sorting);
      }
      if (typeof parsed.search === "string") {
        setSearch(parsed.search);
        setDebouncedSearch(parsed.search);
      }
    } catch {
      // Ignore malformed localStorage state
    }
  }, [storageKey]);

  // Debounce search input by 500ms and reset to first page
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
      setPagination((prev) =>
        prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 },
      );
    }, 500);

    return () => clearTimeout(timer);
  }, [search]);

  // Persist state after mount
  useEffect(() => {
    if (!hasMounted || !storageKey) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          pageSize: pagination.pageSize,
          sorting,
          search,
        }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hasMounted, storageKey, pagination.pageSize, sorting, search]);

  const apiParams: DataTableApiParams = useMemo(() => {
    const activeSort = sorting[0];
    const isAll = pagination.pageSize === PAGE_SIZE_ALL;
    return {
      page: isAll ? 1 : pagination.pageIndex + 1,
      limit: isAll ? Math.max(1, knownTotal) : pagination.pageSize,
      sort: activeSort?.id,
      order: activeSort ? (activeSort.desc ? "desc" : "asc") : undefined,
      search: debouncedSearch.trim(),
    };
  }, [
    pagination.pageIndex,
    pagination.pageSize,
    sorting,
    debouncedSearch,
    knownTotal,
  ]);

  return {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    debouncedSearch,
    apiParams,
    /**
     * Report meta.total from each response. With "All" selected, a larger
     * total triggers one more fetch so newly added rows are included.
     */
    reportTotal,
  };
}
