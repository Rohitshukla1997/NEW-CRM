"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Check, Loader2, Plus, Search } from "lucide-react";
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
  className?: string;
  onCreateNew?: () => void;
  createNewLabel?: string;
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
  className,
  onCreateNew,
  createNewLabel = "Create New",
}: InfiniteScrollSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);

  const containerRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const onSearchChangeRef = useRef(onSearchChange);
  onSearchChangeRef.current = onSearchChange;

  useEffect(() => {
    onSearchChangeRef.current(debouncedSearch);
  }, [debouncedSearch]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { root: listRef.current, threshold: 0.1 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, open, options.length]);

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
    [onChange]
  );

  const displayLabel = value
    ? (options.find((o) => o.value === value)?.label ??
      (selectedLabel && selectedLabel.trim() ? selectedLabel : undefined) ??
      (isLoading ? "Loading..." : "Select..."))
    : null;

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!open) onOpen?.();
          setOpen((prev) => !prev);
        }}
        className={cn(
          "flex w-full items-center justify-between rounded-md border border-input bg-white px-3 h-9 text-sm ring-offset-background",
          "focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-1",
          "disabled:cursor-not-allowed disabled:opacity-50",
          !displayLabel && "text-muted-foreground"
        )}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className="truncate text-left">{displayLabel ?? placeholder}</span>
        <ChevronDown
          className={cn(
            "ml-2 h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200",
            open && "rotate-180"
          )}
        />
      </button>

      {open && (
        <div
          className={cn(
            "absolute z-50 w-full rounded-md border border-slate-200 bg-white shadow-xl",
            "animate-in fade-in-0 zoom-in-95",
            dropUp ? "bottom-full mb-1.5" : "top-full mt-1.5"
          )}
        >
          <div className="flex items-center border-b border-slate-200 px-3 py-2 gap-2">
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
                      "hover:bg-slate-100 hover:text-slate-900",
                      value === option.value && "bg-slate-100/80 font-medium"
                    )}
                  >
                    <span className="flex-1 whitespace-normal break-words leading-snug">
                      {option.label}
                    </span>
                    {value === option.value && (
                      <Check className="ml-2 h-4 w-4 shrink-0 text-blue-600" />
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

          {onCreateNew && (
            <div className="border-t border-slate-200 p-1.5 bg-slate-50/70">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setSearch("");
                  onCreateNew();
                }}
                className="flex w-full items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 transition-colors"
              >
                <Plus className="h-3.5 w-3.5" />
                {createNewLabel}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
