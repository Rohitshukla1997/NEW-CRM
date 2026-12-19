/**
 * Browser-side Excel (.xlsx) and CSV helpers. exceljs is loaded on demand so
 * it stays out of the page bundle until someone exports or imports.
 */

export type Cell = string | number | null | undefined;

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Writes a single-sheet .xlsx with a bold header row and fitted column widths. */
export async function exportRowsToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: Cell[][]
) {
  const { default: ExcelJS } = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName.slice(0, 31));

  sheet.addRow(headers);
  rows.forEach((r) => sheet.addRow(r.map((c) => c ?? "")));

  const header = sheet.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E2330" } };
  sheet.views = [{ state: "frozen", ySplit: 1 }];

  headers.forEach((h, i) => {
    const longest = Math.max(
      h.length,
      ...rows.map((r) => String(r[i] ?? "").length)
    );
    sheet.getColumn(i + 1).width = Math.min(60, Math.max(10, longest + 2));
  });

  const buffer = await workbook.xlsx.writeBuffer();
  downloadBlob(
    new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`
  );
}

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field !== "" || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

/**
 * Reads the first sheet of an .xlsx or a .csv file into a header row plus
 * data rows, all as trimmed strings. Fully blank rows are dropped.
 */
export async function readSpreadsheetFile(
  file: File
): Promise<{ headers: string[]; rows: string[][] }> {
  let grid: string[][];
  const name = file.name.toLowerCase();

  if (name.endsWith(".csv")) {
    grid = parseCsv(await file.text());
  } else if (name.endsWith(".xlsx")) {
    const { default: ExcelJS } = await import("exceljs");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("The workbook has no sheets");
    grid = [];
    sheet.eachRow({ includeEmpty: false }, (row) => {
      const values: string[] = [];
      for (let c = 1; c <= sheet.columnCount; c++) {
        // .text flattens hyperlinks (auto-linked emails), rich text and formulas.
        values.push(row.getCell(c).text ?? "");
      }
      grid.push(values);
    });
  } else {
    throw new Error("Unsupported file type. Upload a .xlsx or .csv file.");
  }

  const cleaned = grid
    .map((r) => r.map((c) => String(c ?? "").trim()))
    .filter((r) => r.some((c) => c !== ""));
  const [headers = [], ...rows] = cleaned;
  return { headers, rows };
}
