"use client";

import { useRef, useState } from "react";
import { toast } from "sonner";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { exportRowsToExcel, readSpreadsheetFile } from "@/lib/spreadsheet";

const MAX_ROWS = 200;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type Field = "name" | "email" | "password" | "roleTitle";

/** Accepted header spellings (lower-cased, letters/digits only). */
const HEADER_ALIASES: Record<string, Field> = {
  name: "name",
  directorname: "name",
  fullname: "name",
  email: "email",
  loginemail: "email",
  username: "email",
  password: "password",
  roletitle: "roleTitle",
  role: "roleTitle",
  title: "roleTitle",
};

type PreviewRow = {
  name: string;
  email: string;
  password: string;
  roleTitle: string;
  error?: string;
};

type ImportResult = {
  created: number;
  skipped: number;
  failed: number;
  results: { row: number; email: string; status: string; reason?: string }[];
};

function validate(row: Omit<PreviewRow, "error">): string | undefined {
  if (row.name.length < 2) return "Name must be at least 2 characters";
  if (!EMAIL_RE.test(row.email)) return "Invalid email";
  if (row.password.length < 6) return "Password must be at least 6 characters";
  return undefined;
}

export function DirectorImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => Promise<void> | void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const reset = () => {
    setFileName("");
    setRows([]);
    setResult(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleOpenChange = (next: boolean) => {
    if (submitting) return;
    if (!next) reset();
    onOpenChange(next);
  };

  const downloadTemplate = () =>
    exportRowsToExcel("directors-import-template.xlsx", "Directors", [
      "name",
      "email",
      "password",
      "roleTitle",
    ], [["Rajesh Verma", "rajesh@company.com", "ChangeMe123", "Managing Director"]]);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    try {
      const { headers, rows: raw } = await readSpreadsheetFile(file);
      const columnFor = headers.map(
        (h) => HEADER_ALIASES[h.toLowerCase().replace(/[^a-z0-9]/g, "")]
      );
      const missing = (["name", "email", "password"] as Field[]).filter(
        (f) => !columnFor.includes(f)
      );
      if (missing.length) {
        toast.error(`Missing column(s): ${missing.join(", ")}`);
        reset();
        return;
      }
      if (raw.length === 0) {
        toast.error("The file has no data rows");
        reset();
        return;
      }
      if (raw.length > MAX_ROWS) {
        toast.error(`At most ${MAX_ROWS} rows per import (file has ${raw.length})`);
        reset();
        return;
      }

      const parsed = raw.map((cells) => {
        const r = { name: "", email: "", password: "", roleTitle: "" };
        columnFor.forEach((field, i) => {
          if (field) r[field] = cells[i] ?? "";
        });
        r.email = r.email.toLowerCase();
        return { ...r, error: validate(r) };
      });
      setFileName(file.name);
      setRows(parsed);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read the file");
      reset();
    }
  };

  const validRows = rows.filter((r) => !r.error);

  const submit = async () => {
    if (validRows.length === 0) return;
    setSubmitting(true);
    try {
      const res = await fetch("/api/v1/superadmin/executives", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "bulk_import",
          rows: validRows.map(({ name, email, password, roleTitle }) => ({
            name,
            email,
            password,
            ...(roleTitle ? { roleTitle } : {}),
          })),
        }),
      });
      const payload = (await res.json()) as {
        data?: ImportResult;
        error?: string;
        reason?: string;
      };
      if (!res.ok || !payload.data) {
        toast.error(payload.reason ?? payload.error ?? "Import failed");
        return;
      }
      setResult(payload.data);
      toast.success(
        `Imported ${payload.data.created} director(s)` +
          (payload.data.skipped ? `, ${payload.data.skipped} skipped` : "") +
          (payload.data.failed ? `, ${payload.data.failed} failed` : "")
      );
      await onImported();
    } finally {
      setSubmitting(false);
    }
  };

  const problems = result?.results.filter((r) => r.status !== "created") ?? [];

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="rounded-2xl shadow-2xl border-slate-100 sm:max-w-2xl bg-white">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold text-slate-900">
            Bulk Import Directors
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Upload a .xlsx or .csv file with columns <code>name</code>,{" "}
            <code>email</code>, <code>password</code> and optional{" "}
            <code>roleTitle</code>. Emails that already exist are skipped. Max{" "}
            {MAX_ROWS} rows.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <div className="space-y-3 text-sm">
            <div className="flex gap-4">
              <span className="text-emerald-700 font-medium">Created: {result.created}</span>
              <span className="text-amber-700 font-medium">Skipped: {result.skipped}</span>
              <span className="text-red-700 font-medium">Failed: {result.failed}</span>
            </div>
            {problems.length > 0 && (
              <div className="max-h-64 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="bg-slate-50 sticky top-0">
                    <tr>
                      <th className="px-2 py-1.5 text-left">Email</th>
                      <th className="px-2 py-1.5 text-left">Status</th>
                      <th className="px-2 py-1.5 text-left">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {problems.map((p) => (
                      <tr key={p.row} className="border-t border-slate-100">
                        <td className="px-2 py-1.5 font-mono">{p.email || "—"}</td>
                        <td className="px-2 py-1.5 capitalize">{p.status}</td>
                        <td className="px-2 py-1.5 text-slate-600">{p.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => fileRef.current?.click()}
              >
                <FileSpreadsheet className="h-4 w-4" />
                {fileName ? "Choose another file" : "Choose file"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="gap-1.5"
                onClick={downloadTemplate}
              >
                <Download className="h-4 w-4" />
                Download template
              </Button>
              {fileName && (
                <span className="text-xs text-slate-500 truncate max-w-[16rem]">
                  {fileName}
                </span>
              )}
            </div>

            {rows.length > 0 && (
              <>
                <p className="text-xs text-slate-600">
                  {validRows.length} of {rows.length} row(s) ready to import
                  {rows.length > validRows.length &&
                    `, ${rows.length - validRows.length} with errors will be left out`}
                  .
                </p>
                <div className="max-h-72 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50 sticky top-0">
                      <tr>
                        <th className="px-2 py-1.5 text-left">#</th>
                        <th className="px-2 py-1.5 text-left">Name</th>
                        <th className="px-2 py-1.5 text-left">Email</th>
                        <th className="px-2 py-1.5 text-left">Role</th>
                        <th className="px-2 py-1.5 text-left">Check</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr
                          key={i}
                          className={`border-t border-slate-100 ${r.error ? "bg-red-50" : ""}`}
                        >
                          <td className="px-2 py-1.5 text-slate-400">{i + 1}</td>
                          <td className="px-2 py-1.5">{r.name || "—"}</td>
                          <td className="px-2 py-1.5 font-mono">{r.email || "—"}</td>
                          <td className="px-2 py-1.5">
                            {r.roleTitle || "Managing Director"}
                          </td>
                          <td
                            className={`px-2 py-1.5 ${r.error ? "text-red-700" : "text-emerald-700"}`}
                          >
                            {r.error ?? "OK"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        )}

        <DialogFooter className="pt-2">
          {result ? (
            <>
              <Button type="button" variant="outline" onClick={reset}>
                Import another file
              </Button>
              <Button
                type="button"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                onClick={() => handleOpenChange(false)}
              >
                Done
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleOpenChange(false)}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="button"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white gap-1.5"
                onClick={submit}
                disabled={submitting || validRows.length === 0}
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Import {validRows.length || ""} director(s)
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
