"use client";

import { useEffect, useMemo, useState } from "react";
import type { PaginationState, SortingState } from "@tanstack/react-table";

export interface UseDataTableOptions {
  storageKey?: string;
  initialPageSize?: number;
  initialSorting?: SortingState;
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
}: UseDataTableOptions = {}) {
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
      if (typeof parsed.pageSize === "number" && parsed.pageSize > 0) {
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
        prev.pageIndex === 0 ? prev : { ...prev, pageIndex: 0 }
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
        })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [hasMounted, storageKey, pagination.pageSize, sorting, search]);

  const apiParams: DataTableApiParams = useMemo(() => {
    const activeSort = sorting[0];
    return {
      page: pagination.pageIndex + 1,
      limit: pagination.pageSize,
      sort: activeSort?.id,
      order: activeSort ? (activeSort.desc ? "desc" : "asc") : undefined,
      search: debouncedSearch.trim(),
    };
  }, [pagination.pageIndex, pagination.pageSize, sorting, debouncedSearch]);

  return {
    pagination,
    setPagination,
    sorting,
    setSorting,
    search,
    setSearch,
    debouncedSearch,
    apiParams,
  };
}
