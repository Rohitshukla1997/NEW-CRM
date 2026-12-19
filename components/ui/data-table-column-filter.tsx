"use client";

import { useMemo, useState } from "react";
import { Filter, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

export interface ColumnFilterOption {
  value: string;
  label: string;
}

interface DataTableColumnFilterProps {
  /** Column name, used for the button's accessible label. */
  title: string;
  options: ColumnFilterOption[];
  /** Values kept by the filter. Empty = no filter (everything shown). */
  selected: string[];
  onChange: (next: string[]) => void;
}

const SEARCH_THRESHOLD = 7;

/**
 * Excel-style column filter: a funnel in the header opens a checklist of the
 * column's values. Changes are drafted and applied with OK, like Excel.
 */
export function DataTableColumnFilter({
  title,
  options,
  selected,
  onChange,
}: DataTableColumnFilterProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");

  const isActive = selected.length > 0;
  const allValues = useMemo(() => options.map((o) => o.value), [options]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? options.filter((o) => o.label.toLowerCase().includes(q)) : options;
  }, [options, query]);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      // No filter means every value is ticked, as in Excel.
      setDraft(new Set(isActive ? selected : allValues));
      setQuery("");
    }
    setOpen(next);
  };

  const toggle = (value: string, checked: boolean) => {
    setDraft((prev) => {
      const next = new Set(prev);
      if (checked) next.add(value);
      else next.delete(value);
      return next;
    });
  };

  const visibleValues = visible.map((o) => o.value);
  const allVisibleChecked =
    visibleValues.length > 0 && visibleValues.every((v) => draft.has(v));
  const someVisibleChecked = visibleValues.some((v) => draft.has(v));

  const toggleAllVisible = (checked: boolean) => {
    setDraft((prev) => {
      const next = new Set(prev);
      for (const v of visibleValues) {
        if (checked) next.add(v);
        else next.delete(v);
      }
      return next;
    });
  };

  const apply = () => {
    const everything = allValues.every((v) => draft.has(v));
    onChange(everything ? [] : allValues.filter((v) => draft.has(v)));
    setOpen(false);
  };

  const clear = () => {
    onChange([]);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={
              isActive ? `Filter ${title} (${selected.length} selected)` : `Filter ${title}`
            }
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
      <PopoverContent align="start" className="w-64 p-0 gap-0 bg-white">
        {options.length > SEARCH_THRESHOLD && (
          <div className="relative border-b border-slate-100 p-2">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search"
              aria-label={`Search ${title} values`}
              className="h-8 pl-7 text-xs"
            />
          </div>
        )}

        <div className="max-h-64 overflow-y-auto p-1.5">
          {visible.length === 0 ? (
            <p className="px-2 py-3 text-center text-xs text-slate-500">No matches</p>
          ) : (
            <>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50">
                <Checkbox
                  checked={allVisibleChecked}
                  indeterminate={!allVisibleChecked && someVisibleChecked}
                  onCheckedChange={(checked) => toggleAllVisible(checked)}
                />
                Select all
              </label>
              {visible.map((option) => (
                <label
                  key={option.value || "__blank__"}
                  className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
                >
                  <Checkbox
                    checked={draft.has(option.value)}
                    onCheckedChange={(checked) => toggle(option.value, checked)}
                  />
                  <span className="truncate">{option.label}</span>
                </label>
              ))}
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-slate-100 p-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={clear}
            disabled={!isActive}
            className="h-8 text-xs"
          >
            Clear filter
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={apply}
            disabled={draft.size === 0}
            className="h-8 bg-[#1e2330] text-xs text-white hover:bg-[#2a3142]"
          >
            OK
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
