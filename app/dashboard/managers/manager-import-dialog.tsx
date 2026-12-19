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

type Field =
  | "name"
  | "email"
  | "password"
  | "mobile"
  | "employeeId"
  | "roleTitle"
  | "reportingToEmail";

const HEADER_ALIASES: Record<string, Field> = {
  name: "name",
  fullname: "name",
  managername: "name",
  email: "email",
  officialemail: "email",
  username: "email",
  password: "password",
  mobile: "mobile",
  phone: "mobile",
  employeeid: "employeeId",
  empid: "employeeId",
  roletitle: "roleTitle",
  role: "roleTitle",
  designation: "roleTitle",
  reportingtoemail: "reportingToEmail",
  reportingto: "reportingToEmail",
  manageremail: "reportingToEmail",
  departmentheademail: "reportingToEmail",
};

type PreviewRow = {
  name: string;
  email: string;
  password: string;
  mobile: string;
  employeeId: string;
  roleTitle: string;
  reportingToEmail: string;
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

export function ManagerImportDialog({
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
    exportRowsToExcel(
      "managers-import-template.xlsx",
      "Managers",
      [
        "name",
        "email",
        "password",
        "mobile",
        "employeeId",
        "roleTitle",
        "reportingToEmail",
      ],
      [
        [
          "Suresh Nair",
          "suresh.mgr@company.com",
          "ChangeMe123",
          "9876543210",
          "EMP-100001",
          "Manager",
          "depthead@company.com",
        ],
      ]
    );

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
        const r = {
          name: "",
          email: "",
          password: "",
          mobile: "",
          employeeId: "",
          roleTitle: "",
          reportingToEmail: "",
        };
        columnFor.forEach((field, i) => {
          if (field) r[field] = (cells[i] ?? "").trim();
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
      const res = await fetch("/api/v1/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "bulk_import",
          defaultTier: "MANAGER",
          rows: validRows.map(
            ({ name, email, password, mobile, employeeId, roleTitle, reportingToEmail }) => ({
              name,
              email,
              password,
              ...(mobile ? { mobile } : {}),
              ...(employeeId ? { employeeId } : {}),
              ...(roleTitle ? { roleTitle } : {}),
              ...(reportingToEmail ? { reportingToEmail } : {}),
            })
          ),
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
        `Imported ${payload.data.created} manager(s)` +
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
            Bulk Import Managers (Level 5)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-500">
            Upload an Excel (.xlsx) or CSV file with up to {MAX_ROWS} rows. Required
            columns: <code>name</code>, <code>email</code>, <code>password</code>.
            Optional: <code>mobile</code>, <code>employeeId</code>,{" "}
            <code>roleTitle</code>, <code>reportingToEmail</code> (Department Head L4).
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={downloadTemplate}
              >
                <Download className="h-3.5 w-3.5" />
                Download Template
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 text-xs gap-1.5"
                onClick={() => fileRef.current?.click()}
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {fileName || "Choose Excel / CSV File"}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => handleFile(e.target.files?.[0])}
              />
            </div>

            {rows.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-slate-600">
                  Found <strong>{rows.length}</strong> row(s):{" "}
                  <strong className="text-emerald-700">{validRows.length} valid</strong>
                  {rows.length - validRows.length > 0 && (
                    <>
                      ,{" "}
                      <strong className="text-red-600">
                        {rows.length - validRows.length} invalid
                      </strong>
                    </>
                  )}
                </p>
                <div className="max-h-60 overflow-auto rounded-lg border border-slate-200">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                      <tr>
                        <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                          Name
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                          Email
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                          Reports To (L4)
                        </th>
                        <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r, i) => (
                        <tr key={i} className="border-b last:border-b-0 border-slate-100">
                          <td className="px-2.5 py-1.5 text-slate-900">{r.name || "—"}</td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-700">
                            {r.email || "—"}
                          </td>
                          <td className="px-2.5 py-1.5 font-mono text-slate-600">
                            {r.reportingToEmail || "—"}
                          </td>
                          <td className="px-2.5 py-1.5">
                            {r.error ? (
                              <span className="text-red-600 font-medium">{r.error}</span>
                            ) : (
                              <span className="text-emerald-700 font-medium">Ready</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <DialogFooter className="pt-2">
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
                disabled={submitting || validRows.length === 0}
                onClick={submit}
              >
                {submitting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Importing...
                  </>
                ) : (
                  <>
                    <Upload className="h-3.5 w-3.5" />
                    Import {validRows.length} Manager{validRows.length === 1 ? "" : "s"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xl font-bold text-emerald-700">{result.created}</p>
                <p className="text-[11px] font-medium text-emerald-700">Created</p>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                <p className="text-xl font-bold text-amber-700">{result.skipped}</p>
                <p className="text-[11px] font-medium text-amber-700">Skipped</p>
              </div>
              <div className="rounded-lg border border-red-200 bg-red-50 p-3">
                <p className="text-xl font-bold text-red-700">{result.failed}</p>
                <p className="text-[11px] font-medium text-red-700">Failed</p>
              </div>
            </div>

            {problems.length > 0 && (
              <div className="max-h-48 overflow-auto rounded-lg border border-slate-200">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                        Row
                      </th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                        Email
                      </th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                        Status
                      </th>
                      <th className="px-2.5 py-1.5 text-left font-semibold text-slate-600">
                        Reason
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {problems.map((p, i) => (
                      <tr key={i} className="border-b last:border-b-0 border-slate-100">
                        <td className="px-2.5 py-1.5 font-mono text-slate-600">{p.row}</td>
                        <td className="px-2.5 py-1.5 font-mono text-slate-700">{p.email}</td>
                        <td className="px-2.5 py-1.5 capitalize text-slate-700">
                          {p.status}
                        </td>
                        <td className="px-2.5 py-1.5 text-slate-600">{p.reason ?? "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button
                type="button"
                className="bg-[#1e2330] hover:bg-[#2a3142] text-white"
                onClick={() => handleOpenChange(false)}
              >
                Done
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
