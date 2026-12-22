"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { Check, Plus, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "cn";

export type LinkFieldOption = {
  value: string;
  label: string;
  description?: string;
  meta?: Record<string, string | undefined>;
};

export type LinkFieldColumn = {
  key: string;
  label: string;
  mono?: boolean;
};

type LinkFieldSelectProps = {
  value: string;
  onChange: (value: string, option?: LinkFieldOption) => void;
  options: LinkFieldOption[];
  placeholder?: string;
  entityLabel?: string;
  filterDescription?: React.ReactNode;
  onCreateNew?: (initialQuery: string) => void;
  advancedColumns?: LinkFieldColumn[];
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

export function LinkFieldSelect({
  value,
  onChange,
  options,
  placeholder = "",
  entityLabel = "Record",
  filterDescription,
  onCreateNew,
  advancedColumns,
  disabled = false,
  className,
}: LinkFieldSelectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((opt) => opt.value === value) || null,
    [options, value]
  );

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlightIndex, setHighlightIndex] = useState(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [advancedQuery, setAdvancedQuery] = useState("");

  useEffect(() => {
    if (!open) {
      setQuery(selectedOption?.label || "");
    }
  }, [selectedOption, open]);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setQuery(selectedOption?.label || "");
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [selectedOption]);

  const filtered = useMemo(() => {
    const q = open && query.trim() !== (selectedOption?.label || "") ? query.trim().toLowerCase() : "";
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        (opt.meta && Object.values(opt.meta).some((v) => v && v.toLowerCase().includes(q)))
    );
  }, [options, query, open, selectedOption]);

  const advancedFiltered = useMemo(() => {
    const q = advancedQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) =>
        opt.label.toLowerCase().includes(q) ||
        (opt.description && opt.description.toLowerCase().includes(q)) ||
        (opt.meta && Object.values(opt.meta).some((v) => v && v.toLowerCase().includes(q)))
    );
  }, [options, advancedQuery]);

  const selectOption = (opt: LinkFieldOption) => {
    onChange(opt.value, opt);
    setQuery(opt.label);
    setOpen(false);
    setAdvancedOpen(false);
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange("", undefined);
    setQuery("");
    setHighlightIndex(0);
    inputRef.current?.focus();
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) {
      setOpen(true);
      return;
    }
    if (!open) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlightIndex((i) => Math.min(i + 1, Math.max(0, filtered.length - 1)));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlightIndex((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const target = filtered[highlightIndex];
      if (target) {
        selectOption(target);
      } else if (onCreateNew) {
        const typed = query.trim();
        setOpen(false);
        onCreateNew(typed);
      }
    } else if (e.key === "Escape") {
      setOpen(false);
      setQuery(selectedOption?.label || "");
    }
  };

  const columns: LinkFieldColumn[] = advancedColumns || [
    { key: "description", label: "Details" },
  ];

  return (
    <div ref={containerRef} className={cn("relative", className)}>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-autocomplete="list"
          disabled={disabled}
          value={query}
          placeholder={placeholder}
          onFocus={() => {
            setOpen(true);
            setHighlightIndex(0);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setHighlightIndex(0);
            if (!e.target.value && value) {
              onChange("", undefined);
            }
          }}
          onKeyDown={handleKeyDown}
          className={cn(
            "h-9 w-full rounded-lg border border-slate-300 bg-slate-100/70 px-3 pr-8 text-xs text-slate-900 transition-colors outline-none placeholder:text-slate-400 focus:border-slate-400 focus:bg-slate-100 focus:ring-2 focus:ring-slate-200 disabled:cursor-not-allowed disabled:opacity-50"
          )}
        />
        {value && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            onClick={handleClear}
            title={`Clear ${entityLabel}`}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+4px)] z-50 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
        >
          {filterDescription && (
            <div className="mb-1.5 rounded-lg bg-slate-100 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
              {filterDescription}
            </div>
          )}

          {filtered.length > 0 ? (
            <div className="max-h-48 overflow-y-auto">
              {filtered.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isActive = idx === highlightIndex;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightIndex(idx)}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      selectOption(opt);
                    }}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                      isActive ? "bg-slate-100 text-slate-900" : "text-slate-700 hover:bg-slate-50"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="truncate font-medium text-slate-900">{opt.label}</div>
                      {opt.description && (
                        <div className="truncate text-[11px] text-slate-500">{opt.description}</div>
                      )}
                    </div>
                    {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-slate-700" />}
                  </button>
                );
              })}
            </div>
          ) : (
            query.trim() && (
              <div className="px-3 py-2 text-[11px] text-slate-400">
                No {entityLabel.toLowerCase()} matching &ldquo;{query.trim()}&rdquo;
              </div>
            )
          )}

          {(onCreateNew || options.length > 0) && (
            <div className={cn("space-y-0.5", filtered.length > 0 && "mt-1 border-t border-slate-100 pt-1")}>
              {onCreateNew && (
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    const typed = query.trim() === (selectedOption?.label || "") ? "" : query.trim();
                    setOpen(false);
                    onCreateNew(typed);
                  }}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-900 transition-colors hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                  <span>Create a new {entityLabel}</span>
                </button>
              )}

              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  setOpen(false);
                  setAdvancedQuery("");
                  setAdvancedOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-900 transition-colors hover:bg-slate-100"
              >
                <Search className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                <span>Advanced Search</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Advanced Search Modal */}
      <Dialog open={advancedOpen} onOpenChange={setAdvancedOpen}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Select {entityLabel}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input
                autoFocus
                value={advancedQuery}
                onChange={(e) => setAdvancedQuery(e.target.value)}
                placeholder={`Search ${entityLabel.toLowerCase()} by name, city, phone, or GSTIN...`}
                className="h-9 pl-8 text-xs"
              />
            </div>

            {filterDescription && (
              <div className="rounded-lg bg-slate-100 px-3 py-1.5 text-[11px] text-slate-600">
                {filterDescription}
              </div>
            )}

            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 border-b border-slate-200 bg-slate-50 text-left text-slate-600">
                  <tr>
                    <th className="border-r border-slate-200 px-3 py-2">{entityLabel}</th>
                    {columns.map((col, idx) => (
                      <th
                        key={col.key}
                        className={cn(
                          "px-3 py-2",
                          idx < columns.length - 1 && "border-r border-slate-200"
                        )}
                      >
                        {col.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {advancedFiltered.length === 0 ? (
                    <tr>
                      <td
                        colSpan={columns.length + 1}
                        className="py-8 text-center text-slate-400"
                      >
                        No matching {entityLabel.toLowerCase()} records found.
                      </td>
                    </tr>
                  ) : (
                    advancedFiltered.map((opt) => (
                      <tr
                        key={opt.value}
                        onClick={() => selectOption(opt)}
                        className={cn(
                          "cursor-pointer hover:bg-slate-50",
                          opt.value === value && "bg-slate-100"
                        )}
                      >
                        <td className="border-r border-slate-200 px-3 py-2 font-medium text-slate-900">
                          {opt.label}
                        </td>
                        {columns.map((col, idx) => (
                          <td
                            key={col.key}
                            className={cn(
                              "px-3 py-2 text-slate-600",
                              col.mono && "font-mono",
                              idx < columns.length - 1 && "border-r border-slate-200"
                            )}
                          >
                            {opt.meta?.[col.key] || "—"}
                          </td>
                        ))}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
