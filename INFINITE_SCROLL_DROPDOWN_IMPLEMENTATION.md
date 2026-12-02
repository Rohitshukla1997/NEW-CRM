# Infinite Scroll Searchable Dropdown — Complete Implementation Guide

At [lead-appointmenAdd-dialog.tsx](file:///d:/Lead_Management/Leads-By-Rocketsales/app/dashboard/lead-generation/lead-appointmenAdd-dialog.tsx#L382-L409), the searchable + infinite-scroll dropdown is powered by **`InfiniteScrollSelect`** (`components/ui/infinite-scroll-select.tsx`) combined with **TanStack React Query `useInfiniteQuery`** (`hooks/use-leads.ts`) and **`useDebounce`** (`hooks/use-debounce.ts`).

---

## 1. How It Works (Architecture & Data Flow)

1. **Trigger & Popover (`InfiniteScrollSelect`)**:
   - Renders a custom accessible `<button aria-haspopup="listbox">` trigger and an absolute-positioned dropdown panel (`top-full mt-1.5` or `bottom-full mb-1.5` when `dropUp` is `true`).
   - Closes automatically on outside click (`mousedown` listener on `document`) and clears the local `search` input.
   - Auto-focuses the search `<input>` `50ms` after opening.
2. **Debounced Search**:
   - Typing in the search input updates local `search` state immediately.
   - `useDebounce(search, 300)` waits **300ms** after the user stops typing, then calls `onSearchChange(debouncedSearch)`.
   - The parent updates `leadSearch` state, which is part of React Query's `queryKey` (`[..., "infinite", { search: leadSearch }]`), causing React Query to automatically reset to `page = 1` and fetch matching results.
3. **Infinite Scroll (`IntersectionObserver`)**:
   - A `sentinelRef` `<div />` sits at the bottom of the scrollable `role="listbox"` container (`listRef`).
   - An `IntersectionObserver` (with `root: listRef.current, threshold: 0.1`) watches `sentinelRef`.
   - When the user scrolls to the bottom and `sentinelRef` becomes visible—and `hasNextPage && !isFetchingNextPage`—it calls `fetchNextPage()`.
4. **Pagination Flattening (`useMemo`)**:
   - `useInfiniteQuery` returns `data.pages` (an array of API pages).
   - The parent flattens `data.pages.flatMap(...)` into `{ value: string; label: string }[]` (`SelectOption[]`) and passes it to `InfiniteScrollSelect`.
5. **Edit-Mode Fallback (`selectedLabel`)**:
   - If a value is pre-selected before its page is loaded, `displayLabel` checks `options.find(o => o.value === value)?.label`, then falls back to `selectedLabel`, then `"Loading..."` / `"Select..."`.

---

## 2. Step-by-Step Code to Copy Into Your Other Project

### Step 1: `hooks/use-debounce.ts`
```ts
import { useEffect, useState } from "react";

export function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedValue(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debouncedValue;
}
```

### Step 2: `components/ui/infinite-scroll-select.tsx`
Requires `lucide-react` (`ChevronDown`, `Check`, `Loader2`, `Search`) and `cn` (`@/lib/utils`).

```tsx
"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Check, Loader2, Search } from "lucide-react";
import { useDebounce } from "@/hooks/use-debounce";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

interface InfiniteScrollSelectProps {
  value: string;
  onChange: (value: string, label?: string) => void;
  placeholder?: string;
  disabled?: boolean;
  onSearchChange: (search: string) => void;
  options: SelectOption[];
  isLoading?: boolean;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  fetchNextPage: () => void;
  selectedLabel?: string;
  onOpen?: () => void;
  dropUp?: boolean;
  maxListHeight?: string;
}

export function InfiniteScrollSelect({
  value,
  onChange,
  placeholder = "Select an option",
  disabled = false,
  onSearchChange,
  options,
  isLoading = false,
  hasNextPage = false,
  isFetchingNextPage = false,
  fetchNextPage,
  selectedLabel,
  onOpen,
  dropUp = false,
  maxListHeight = "max-h-52",
}: InfiniteScrollSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    onSearchChange(debouncedSearch);
  }, [debouncedSearch, onSearchChange]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { root: listRef.current, threshold: 0.1 },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setSearch("");
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    if (open) {
      const timer = setTimeout(() => searchInputRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const handleSelect = useCallback(
    (optionValue: string, optionLabel: string) => {
      onChange(optionValue, optionLabel);
      setOpen(false);
      setSearch("");
    },
    [onChange],
  );

  const displayLabel = value
    ? (options.find((o) => o.value === value)?.label ??
      selectedLabel ??
      (isLoading ? "Loading..." : "Select..."))
    : null;

  return (
    <div ref={containerRef} className="relative w-full">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((prev) => !prev);
        }}
        className={cn(
          "flex w-full items-center justify-between rounded-md border border-input bg-background px-3 h-10 text-sm ring-offset-background",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
          "disabled:cursor-not-allowed disabled:opacity-50",
          !displayLabel && "text-muted-foreground",
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate">{displayLabel ?? placeholder}</span>
        <ChevronDown
          className={cn(
            "ml-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open && (
        <div
          className={cn(
            "absolute z-50 w-full rounded-md border border-border bg-popover shadow-xl",
            "animate-in fade-in-0 zoom-in-95",
            dropUp ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}
        >
          <div className="flex items-center border-b border-border px-3 py-2 gap-2">
            <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>

          <div
            ref={listRef}
            role="listbox"
            className={cn("overflow-y-auto py-1", maxListHeight)}
          >
            {isLoading && options.length === 0 ? (
              <div className="flex items-center justify-center py-6 text-sm text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading…
              </div>
            ) : options.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                No results found
              </p>
            ) : (
              <>
                {options.map((option) => (
                  <div
                    key={option.value}
                    role="option"
                    aria-selected={value === option.value}
                    onClick={() => handleSelect(option.value, option.label)}
                    className={cn(
                      "relative flex cursor-pointer select-none items-center px-3 py-2 text-sm",
                      "hover:bg-accent hover:text-accent-foreground",
                      value === option.value && "bg-accent/60 font-medium",
                    )}
                  >
                    <span className="flex-1 truncate">{option.label}</span>
                    {value === option.value && (
                      <Check className="ml-2 h-4 w-4 shrink-0 text-primary" />
                    )}
                  </div>
                ))}

                <div ref={sentinelRef} className="py-1">
                  {isFetchingNextPage && (
                    <div className="flex items-center justify-center py-2 text-xs text-muted-foreground gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Loading more…
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
```

### Step 3: Infinite React Query Hook (`hooks/use-items.ts`)
Your backend endpoint must return `{ data: T[], pagination: { page: number, totalPages: number } }`:

```ts
import { useInfiniteQuery } from "@tanstack/react-query";

export function useInfiniteItems(
  params?: { search?: string; limit?: number },
  options?: { enabled?: boolean },
) {
  return useInfiniteQuery({
    queryKey: ["items", "infinite", params],
    queryFn: ({ pageParam = 1 }) =>
      fetchItemsApi({ ...params, page: pageParam as number }),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => {
      if (!lastPage.pagination) return undefined;
      const { page, totalPages } = lastPage.pagination;
      return page < totalPages ? page + 1 : undefined;
    },
    ...options,
  });
}
```

### Step 4: Usage Inside a Form (`react-hook-form` + `FormField`)
```tsx
const [search, setSearch] = useState("");

const {
  data,
  fetchNextPage,
  hasNextPage,
  isFetchingNextPage,
  isLoading,
} = useInfiniteItems({ search }, { enabled: open });

const options = useMemo(() => {
  if (!data) return [];
  return data.pages.flatMap((page) =>
    page.data.map((item) => ({
      value: item._id,
      label: item.name,
    })),
  );
}, [data]);

// Inside JSX:
<FormField
  control={form.control}
  name="itemId"
  render={({ field }) => (
    <FormItem>
      <FormLabel>Select Item *</FormLabel>
      <FormControl>
        <InfiniteScrollSelect
          value={field.value}
          onChange={field.onChange}
          onSearchChange={setSearch}
          options={options}
          isLoading={isLoading}
          hasNextPage={hasNextPage}
          isFetchingNextPage={isFetchingNextPage}
          fetchNextPage={fetchNextPage}
          placeholder="Search and select item..."
        />
      </FormControl>
      <FormMessage />
    </FormItem>
  )}
/>
```
