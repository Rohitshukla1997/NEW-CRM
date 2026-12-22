"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

export type SearchableOption = {
  value: string;
  label: string;
  sublabel?: string;
};

type SearchableSelectProps = {
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  className?: string;
  allowClear?: boolean;
  clearLabel?: string;
  invalid?: boolean;
};

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = "Select option...",
  searchPlaceholder = "Search...",
  disabled = false,
  className,
  allowClear = false,
  clearLabel = "None",
  invalid = false,
}: SearchableSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        opt.value.toLowerCase().includes(q) ||
        (opt.sublabel && opt.sublabel.toLowerCase().includes(q))
    );
  }, [options, query]);

  // Keep the highlighted row in view while moving with the arrow keys.
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  const openWith = (initialQuery: string) => {
    setQuery(initialQuery);
    const idx = initialQuery ? 0 : Math.max(0, options.findIndex((o) => o.value === value));
    setHighlight(idx);
    setOpen(true);
  };

  const choose = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery("");
  };

  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const opt = filtered[highlight];
      if (opt) choose(opt.value);
    }
  };

  // Typing a letter or digit on the closed trigger opens the list with that text searched.
  const onTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (open || disabled || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key.length === 1 && /\S/.test(e.key)) {
      e.preventDefault();
      openWith(e.key);
    } else if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openWith("");
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) openWith("");
        else {
          setOpen(false);
          setQuery("");
        }
      }}
    >
      <PopoverTrigger
        disabled={disabled}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          "flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-input bg-white px-2.5 text-left text-xs transition-colors outline-none hover:bg-slate-50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
          invalid && "border-red-500 focus-visible:border-red-500 focus-visible:ring-red-500/20",
          className
        )}
      >
        <span className={cn("truncate", !selected && "text-slate-400")}>
          {selected ? (
            <span className="flex items-center gap-1.5 truncate">
              <span className="truncate font-medium text-slate-900">{selected.label}</span>
              {selected.sublabel && (
                <span className="truncate text-[11px] text-slate-400">{selected.sublabel}</span>
              )}
            </span>
          ) : (
            placeholder
          )}
        </span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2 gap-1.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <Input
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setHighlight(0);
            }}
            onKeyDown={onSearchKeyDown}
            placeholder={searchPlaceholder}
            className="h-8 pl-7 text-xs"
          />
        </div>
        <div ref={listRef} role="listbox" className="max-h-56 overflow-y-auto py-0.5">
          {allowClear && (
            <button
              type="button"
              onClick={() => {
                onChange("");
                setOpen(false);
                setQuery("");
              }}
              className={cn(
                "flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs text-slate-500 hover:bg-slate-100",
                !value && "bg-slate-100 font-medium text-slate-900"
              )}
            >
              <span>{clearLabel}</span>
              {!value && <Check className="h-3.5 w-3.5 text-slate-700" />}
            </button>
          )}
          {filtered.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-slate-400">No matches found</div>
          ) : (
            filtered.map((opt, i) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-index={i}
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => choose(opt.value)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs",
                    active && "font-medium text-slate-900",
                    i === highlight && "bg-slate-100"
                  )}
                >
                  <span className="truncate">
                    <span className="text-slate-900">{opt.label}</span>
                    {opt.sublabel && (
                      <span className="ml-1.5 text-[11px] text-slate-400">{opt.sublabel}</span>
                    )}
                  </span>
                  {active && <Check className="h-3.5 w-3.5 shrink-0 text-slate-700" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
