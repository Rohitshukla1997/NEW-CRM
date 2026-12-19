"use client";

import { useState } from "react";
import { FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export type ExportFormat = "excel" | "pdf";
export type ExportColumnOption = {
  key: string;
  label: string;
  /** Ticked the first time the dialog opens. Default true. */
  defaultChecked?: boolean;
  /** Short note shown under the label. */
  hint?: string;
};

function loadSaved(
  storageKey: string | undefined,
  all: string[],
  defaults: string[],
): string[] {
  if (!storageKey) return defaults;
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return defaults;
    const saved = (JSON.parse(raw) as unknown[]).filter(
      (k): k is string => typeof k === "string" && all.includes(k),
    );
    return saved.length ? saved : defaults;
  } catch {
    return defaults;
  }
}

/**
 * Asks which columns to include before an export. The last choice is
 * remembered per `storageKey` in this browser.
 */
type Props = {
  /** Opens the dialog for this format; null closes it. */
  format: ExportFormat | null;
  onOpenChange: (open: boolean) => void;
  columns: ExportColumnOption[];
  storageKey?: string;
  busy?: boolean;
  onConfirm: (keys: string[], format: ExportFormat) => void | Promise<void>;
};

export function ExportColumnsDialog(props: Props) {
  const { format, onOpenChange, busy } = props;
  return (
    <Dialog
      open={format !== null}
      onOpenChange={(open) => {
        if (!busy) onOpenChange(open);
      }}
    >
      <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-sm bg-white">
        {/* Remounts on each open so the saved selection is re-read. */}
        {format && (
          <ExportColumnsBody key={format} {...props} format={format} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExportColumnsBody({
  format,
  onOpenChange,
  columns,
  storageKey,
  busy,
  onConfirm,
}: Props & { format: ExportFormat }) {
  const allKeys = columns.map((c) => c.key);
  const [selected, setSelected] = useState<string[]>(() =>
    loadSaved(
      storageKey,
      allKeys,
      columns.filter((c) => c.defaultChecked !== false).map((c) => c.key),
    ),
  );

  const toggle = (key: string, on: boolean) =>
    setSelected((prev) =>
      on
        ? allKeys.filter((k) => k === key || prev.includes(k))
        : prev.filter((k) => k !== key),
    );

  const allOn = selected.length === allKeys.length;

  const confirm = async () => {
    if (selected.length === 0) return;
    // Keep the on-screen column order regardless of click order.
    const ordered = allKeys.filter((k) => selected.includes(k));
    if (storageKey) {
      try {
        localStorage.setItem(storageKey, JSON.stringify(ordered));
      } catch {
        /* storage unavailable: just don't remember */
      }
    }
    await onConfirm(ordered, format);
  };

  const label = format === "pdf" ? "PDF" : "Excel";

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg font-bold text-slate-900">
          Export to {label}
        </DialogTitle>
        <DialogDescription className="text-xs text-slate-500">
          Choose the columns to include.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-2 pt-1">
        <label className="flex items-center gap-2.5 border-b border-slate-100 pb-2 text-sm font-semibold text-slate-800 cursor-pointer">
          <Checkbox
            checked={allOn}
            indeterminate={!allOn && selected.length > 0}
            onCheckedChange={(on) => setSelected(on ? allKeys : [])}
          />
          Select all
        </label>
        {columns.map((c) => (
          <label
            key={c.key}
            className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer"
          >
            <Checkbox
              className="mt-0.5"
              checked={selected.includes(c.key)}
              onCheckedChange={(on) => toggle(c.key, Boolean(on))}
            />
            <span>
              {c.label}
              {c.hint && (
                <span className="block text-xs text-amber-700">{c.hint}</span>
              )}
            </span>
          </label>
        ))}
      </div>

      <DialogFooter className="pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={() => onOpenChange(false)}
          disabled={busy}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className="bg-[#1e2330] hover:bg-[#2a3142] text-white gap-1.5"
          onClick={confirm}
          disabled={busy || selected.length === 0}
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : format === "pdf" ? (
            <FileText className="h-4 w-4" />
          ) : (
            <FileSpreadsheet className="h-4 w-4" />
          )}
          Export {selected.length} column{selected.length === 1 ? "" : "s"}
        </Button>
      </DialogFooter>
    </>
  );
}
