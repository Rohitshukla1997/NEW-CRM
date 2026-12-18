"use client";

import { useQuery } from "@tanstack/react-query";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { Download, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface PayslipRow {
  _id: string;
  employeeId: string;
  fullName: string;
  designation: string;
  departmentName: string;
  organizationName: string;
  payPeriod: string;
  paidDays: number;
  unpaidDays: number;
  earnings: { code: string; name: string; amount: number }[];
  deductions: { code: string; name: string; amount: number }[];
  grossSalary: number;
  totalDeductions: number;
  netSalary: number;
  paymentStatus: string;
}

export default function PayslipsPage() {
  const { data, isLoading } = useQuery<{ payslips: PayslipRow[] }>({
    queryKey: ["hrms-payslips"],
    queryFn: async () => {
      const res = await fetch("/api/v1/hrms/payroll/payslips");
      if (!res.ok) throw new Error("Failed to load payslips");
      return res.json();
    },
  });

  const downloadPdf = (p: PayslipRow) => {
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.text("PAYSLIP", 14, 18);
    doc.setFontSize(10);
    doc.text(`Pay Period: ${p.payPeriod}`, 14, 26);
    doc.text(`Employee: ${p.fullName} (${p.employeeId})`, 14, 32);
    doc.text(
      `Designation: ${p.designation} | Dept: ${p.departmentName || "—"} | Org: ${p.organizationName || "—"}`,
      14,
      38
    );
    doc.text(`Paid Days: ${p.paidDays} | Unpaid Days: ${p.unpaidDays}`, 14, 44);

    autoTable(doc, {
      startY: 52,
      head: [["Earnings", "Amount (INR)", "Deductions", "Amount (INR)"]],
      body: Array.from({
        length: Math.max(p.earnings.length, p.deductions.length),
      }).map((_, i) => [
        p.earnings[i]?.name ?? "",
        p.earnings[i] ? p.earnings[i].amount.toLocaleString("en-IN") : "",
        p.deductions[i]?.name ?? "",
        p.deductions[i] ? p.deductions[i].amount.toLocaleString("en-IN") : "",
      ]),
    });

    const finalY =
      (doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY ?? 100;
    doc.setFontSize(11);
    doc.text(
      `Gross Salary: INR ${p.grossSalary.toLocaleString("en-IN")}`,
      14,
      finalY + 12
    );
    doc.text(
      `Total Deductions: INR ${p.totalDeductions.toLocaleString("en-IN")}`,
      14,
      finalY + 18
    );
    doc.setFontSize(12);
    doc.text(
      `Net Payable: INR ${p.netSalary.toLocaleString("en-IN")}`,
      14,
      finalY + 26
    );

    doc.save(`payslip-${p.employeeId}-${p.payPeriod}.pdf`);
  };

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <FileText className="h-5 w-5 text-slate-800" />
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Payslips
          </h1>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          View released monthly payslips and download official PDF statements.
        </p>
      </div>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {isLoading ? (
          <p className="p-8 text-center text-xs text-slate-400">
            Loading payslips...
          </p>
        ) : (data?.payslips ?? []).length === 0 ? (
          <p className="p-8 text-center text-xs text-slate-400">
            No released payslips available yet.
          </p>
        ) : (
          data?.payslips.map((p) => (
            <div
              key={p._id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono font-bold text-sm text-slate-900">
                    {p.payPeriod}
                  </span>
                  <span className="font-semibold text-sm text-slate-800">
                    {p.fullName}
                  </span>
                  <span className="font-mono text-[11px] text-slate-500">
                    {p.employeeId}
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {p.paymentStatus}
                  </Badge>
                </div>
                <p className="text-xs text-slate-500 mt-0.5 font-mono">
                  Paid Days: {p.paidDays} · Gross ₹
                  {p.grossSalary.toLocaleString("en-IN")} · Deductions ₹
                  {p.totalDeductions.toLocaleString("en-IN")} · Net ₹
                  {p.netSalary.toLocaleString("en-IN")}
                </p>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="h-8 text-xs shrink-0"
                onClick={() => downloadPdf(p)}
              >
                <Download className="h-3.5 w-3.5 mr-1.5" />
                Download PDF
              </Button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
