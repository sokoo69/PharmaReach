import path from "node:path";
import ExcelJS from "exceljs";
import PDFDocument from "pdfkit";
import { toCsv } from "@/lib/csv";
import type { Cell, ColumnType } from "@/modules/reports/schema";
import { toLocale } from "@/lib/i18n/config";

/**
 * File writers for exports. Every exporter produces one ExportTable; these turn it into CSV (UTF-8
 * with BOM so Excel reads Bangla), Excel (typed cells, number formats) or PDF (A4 landscape, Noto
 * Sans Bengali for Bangla runs and its Latin cut for the rest).
 */
export type ExportColumn = { header: string; type: ColumnType };
export type ExportTable = {
  title: string;
  /** Filters / range line under the title. */
  subtitle: string | null;
  columns: ExportColumn[];
  rows: Cell[][];
  totals: Cell[] | null;
  locale: string;
  /** Labels the writers need ("Generated", "Page", "Total"). */
  labels: { generated: string; page: string; total: string };
  generatedAt: Date;
};

export type FileFormat = "CSV" | "XLSX" | "PDF";

export const CONTENT_TYPES: Record<FileFormat, string> = {
  CSV: "text/csv; charset=utf-8",
  XLSX: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  PDF: "application/pdf",
};
export const EXTENSIONS: Record<FileFormat, string> = { CSV: "csv", XLSX: "xlsx", PDF: "pdf" };

const text = (v: Cell) => (v === null || v === undefined ? "" : String(v));

export function writeCsv(t: ExportTable): Uint8Array {
  const rows = [t.columns.map((c) => c.header), ...t.rows.map((r) => r.map(text))];
  if (t.totals)
    rows.push(t.totals.map((v, i) => (i === 0 && v === null ? t.labels.total : text(v))));
  return new TextEncoder().encode(`﻿${toCsv(rows)}`);
}

const NUM_FMT: Partial<Record<ColumnType, string>> = {
  int: "#,##0",
  decimal: "#,##0.0",
  money: "#,##0.00",
  pct: "0.0#%",
};

function excelValue(type: ColumnType, v: Cell): ExcelJS.CellValue {
  if (v === null || v === undefined || v === "") return null;
  if (type === "text") return String(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  return type === "pct" ? n / 100 : n;
}

export async function writeXlsx(t: ExportTable): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.created = t.generatedAt;
  const name = t.title.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Export";
  const ws = wb.addWorksheet(name);
  ws.addRow([t.title]).font = { bold: true, size: 14 };
  ws.addRow([t.subtitle ?? ""]);
  ws.addRow([
    `${t.labels.generated}: ${t.generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
  ]);
  ws.addRow([]);
  const header = ws.addRow(t.columns.map((c) => c.header));
  header.font = { bold: true };
  header.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } };
  });
  const headerRow = header.number;
  for (const r of t.rows) ws.addRow(r.map((v, i) => excelValue(t.columns[i]!.type, v)));
  if (t.totals) {
    const row = ws.addRow(
      t.totals.map((v, i) =>
        i === 0 && v === null ? t.labels.total : excelValue(t.columns[i]!.type, v),
      ),
    );
    row.font = { bold: true };
  }
  t.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    const fmt = NUM_FMT[c.type];
    if (fmt) col.numFmt = fmt;
    if (c.type !== "text") col.alignment = { horizontal: "right" };
    const longest = Math.max(
      c.header.length,
      ...t.rows.slice(0, 500).map((r) => text(r[i]).length),
    );
    col.width = Math.min(48, Math.max(8, longest + 2));
  });
  ws.views = [{ state: "frozen", ySplit: headerRow }];
  ws.autoFilter = {
    from: { row: headerRow, column: 1 },
    to: { row: headerRow, column: t.columns.length },
  };
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

// ── PDF ─────────────────────────────────────────────────────────────────────────────────────────

const FONT_DIR = path.join(process.cwd(), "node_modules/@fontsource/noto-sans-bengali/files");
const FONTS = {
  bn: "noto-sans-bengali-bengali-400-normal.woff",
  bnBold: "noto-sans-bengali-bengali-700-normal.woff",
  la: "noto-sans-bengali-latin-400-normal.woff",
  laBold: "noto-sans-bengali-latin-700-normal.woff",
} as const;

const BENGALI = /([ঀ-৿।॥]+)/;

/** Splits text into runs per script so each uses a font that has its glyphs. */
export function scriptRuns(s: string): { text: string; bengali: boolean }[] {
  return s
    .split(BENGALI)
    .filter(Boolean)
    .map((part) => ({ text: part, bengali: BENGALI.test(part) }));
}

function formatCell(
  type: ColumnType,
  v: Cell,
  nf: { money: Intl.NumberFormat; num: Intl.NumberFormat },
) {
  if (v === null || v === undefined || v === "") return type === "text" ? "" : "—";
  if (type === "text") return String(v);
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v);
  if (type === "money") return nf.money.format(n);
  if (type === "pct") return `${nf.num.format(n)}%`;
  return nf.num.format(n);
}

export async function writePdf(t: ExportTable): Promise<Uint8Array> {
  const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 32, bufferPages: true });
  for (const [k, f] of Object.entries(FONTS)) doc.registerFont(k, path.join(FONT_DIR, f));
  const chunks: Buffer[] = [];
  doc.on("data", (c: Buffer) => chunks.push(c));
  const done = new Promise<void>((resolve) => doc.on("end", () => resolve()));

  const intl = toLocale(t.locale);
  const nf = {
    money: new Intl.NumberFormat(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    num: new Intl.NumberFormat(intl, { maximumFractionDigits: 2 }),
  };
  const size = 8;
  const font = (bengali: boolean, bold: boolean) =>
    bengali ? (bold ? "bnBold" : "bn") : bold ? "laBold" : "la";
  const widthOf = (s: string, bold: boolean, fs = size) =>
    scriptRuns(s).reduce(
      (w, r) => w + doc.font(font(r.bengali, bold)).fontSize(fs).widthOfString(r.text),
      0,
    );
  /** Draws mixed-script text at (x, y), trimmed with "…" to `max` width; align right optional. */
  const draw = (
    s: string,
    x: number,
    y: number,
    max: number,
    opts: { bold?: boolean; right?: boolean; fs?: number } = {},
  ) => {
    const bold = Boolean(opts.bold);
    const fs = opts.fs ?? size;
    let str = s;
    if (widthOf(str, bold, fs) > max) {
      while (str.length > 1 && widthOf(`${str}…`, bold, fs) > max) str = str.slice(0, -1);
      str = `${str}…`;
    }
    let cx = opts.right ? x + max - widthOf(str, bold, fs) : x;
    for (const r of scriptRuns(str)) {
      doc.font(font(r.bengali, bold)).fontSize(fs).text(r.text, cx, y, { lineBreak: false });
      cx += doc.widthOfString(r.text);
    }
  };

  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 14;
  const pad = 4;
  const rowH = 14;
  const cells = t.rows.map((r) => r.map((v, i) => formatCell(t.columns[i]!.type, v, nf)));
  const totals = t.totals?.map((v, i) =>
    i === 0 && v === null ? t.labels.total : formatCell(t.columns[i]!.type, v, nf),
  );

  // Column widths: natural width (header and a sample of rows), scaled to the page.
  const natural = t.columns.map((c, i) =>
    Math.min(
      220,
      Math.max(
        widthOf(c.header, true),
        ...cells.slice(0, 300).map((r) => widthOf(r[i]!, false)),
        totals ? widthOf(totals[i]!, true) : 0,
        24,
      ) +
        pad * 2,
    ),
  );
  const sum = natural.reduce((a, b) => a + b, 0);
  const widths = natural.map((w) => (w * usable) / sum);
  const xs = widths.map((_, i) => left + widths.slice(0, i).reduce((a, b) => a + b, 0));

  let y = doc.page.margins.top;
  draw(t.title, left, y, usable, { bold: true, fs: 14 });
  y += 20;
  if (t.subtitle) {
    draw(t.subtitle, left, y, usable, { fs: 9 });
    y += 14;
  }
  draw(
    `${t.labels.generated}: ${t.generatedAt.toISOString().slice(0, 16).replace("T", " ")} UTC`,
    left,
    y,
    usable,
    { fs: 7 },
  );
  y += 16;

  const header = () => {
    doc.rect(left, y, usable, rowH).fill("#f1f5f9").fillColor("#0f172a");
    t.columns.forEach((c, i) =>
      draw(c.header, xs[i]! + pad, y + 3, widths[i]! - pad * 2, {
        bold: true,
        right: c.type !== "text",
      }),
    );
    y += rowH;
  };
  const line = (values: string[], bold: boolean, shade: boolean) => {
    if (y + rowH > bottom) {
      doc.addPage();
      y = doc.page.margins.top;
      header();
    }
    if (shade) doc.rect(left, y, usable, rowH).fill("#f8fafc").fillColor("#0f172a");
    values.forEach((v, i) =>
      draw(v, xs[i]! + pad, y + 3, widths[i]! - pad * 2, {
        bold,
        right: t.columns[i]!.type !== "text",
      }),
    );
    y += rowH;
  };
  doc.fillColor("#0f172a");
  header();
  cells.forEach((r, i) => line(r, false, i % 2 === 1));
  if (totals) {
    doc
      .moveTo(left, y)
      .lineTo(left + usable, y)
      .strokeColor("#94a3b8")
      .stroke();
    line(totals, true, false);
  }

  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const label = `${t.labels.page} ${i + 1} / ${range.count}`;
    draw(label, left, doc.page.height - doc.page.margins.bottom - 8, usable, {
      fs: 7,
      right: true,
    });
  }
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

export async function writeFile(format: FileFormat, t: ExportTable): Promise<Uint8Array> {
  if (format === "CSV") return writeCsv(t);
  if (format === "XLSX") return writeXlsx(t);
  return writePdf(t);
}
