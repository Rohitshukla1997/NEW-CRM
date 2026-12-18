import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";

export function exportRowsToCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
) {
  const escape = (val: string | number | null | undefined) => {
    const str = String(val ?? "");
    return `"${str.replace(/"/g, '""')}"`;
  };
  const csv = [
    headers.map(escape).join(","),
    ...rows.map((r) => r.map(escape).join(",")),
  ].join("\n");

  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function exportRowsToPdf(
  title: string,
  filename: string,
  headers: string[],
  rows: (string | number | null | undefined)[][]
) {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text(title, 14, 15);
  autoTable(doc, {
    startY: 22,
    head: [headers],
    body: rows.map((r) => r.map((c) => String(c ?? ""))),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 35, 48] },
  });
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
