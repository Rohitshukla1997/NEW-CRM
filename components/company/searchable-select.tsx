"use client";

import React, { useMemo, useState } from "react";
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

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setQuery("");
      }}
    >
      <PopoverTrigger
        disabled={disabled}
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
            onChange={(e) => setQuery(e.target.value)}
            placeholder={searchPlaceholder}
            className="h-8 pl-7 text-xs"
          />
        </div>
        <div className="max-h-56 overflow-y-auto py-0.5">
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
            filtered.map((opt) => {
              const active = opt.value === value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    onChange(opt.value);
                    setOpen(false);
                    setQuery("");
                  }}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-xs hover:bg-slate-100",
                    active && "bg-slate-100 font-medium text-slate-900"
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
