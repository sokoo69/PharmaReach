import ExcelJS from "exceljs";
import { describe, expect, it, vi } from "vitest";
import bn from "@/lib/i18n/messages/bn.json";
import en from "@/lib/i18n/messages/en.json";
import { scriptRuns, writeCsv, writePdf, writeXlsx, type ExportTable } from "./writers";

// The registry imports services; their database client is never used here.
vi.mock("@/lib/db", () => ({ db: {}, unscopedDb: {} }));

const table: ExportTable = {
  title: "ডাক্তার কভারেজ",
  subtitle: "2026-11-01 – 2026-11-30",
  columns: [
    { header: "MPO", type: "text" },
    { header: "Calls", type: "int" },
    { header: "Sales", type: "money" },
    { header: "Coverage", type: "pct" },
  ],
  rows: [
    ['রহিম, "A"', 12, "1500.50", 66.7],
    ["Karim", 3, "0.00", null],
  ],
  totals: [null, 15, "1500.50", 50],
  locale: "bn",
  labels: { generated: "Generated", page: "Page", total: "Total" },
  generatedAt: new Date("2026-12-01T00:00:00Z"),
};

describe("writers", () => {
  it("CSV has a BOM, quoted cells and a labelled totals row", () => {
    const text = new TextDecoder().decode(writeCsv(table));
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.slice(1).trim().split(/\r?\n/);
    expect(lines[0]).toBe("MPO,Calls,Sales,Coverage");
    expect(lines[1]).toBe('"রহিম, ""A""",12,1500.50,66.7');
    expect(lines[3]).toBe("Total,15,1500.50,50");
  });

  it("Excel keeps numbers as numbers with formats", async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(
      Buffer.from(await writeXlsx(table)) as unknown as Parameters<typeof wb.xlsx.load>[0],
    );
    const ws = wb.worksheets[0]!;
    const header = 5;
    expect(ws.getRow(header).getCell(1).value).toBe("MPO");
    const row = ws.getRow(header + 1);
    expect(row.getCell(2).value).toBe(12);
    expect(row.getCell(3).value).toBe(1500.5);
    expect(row.getCell(4).value).toBeCloseTo(0.667);
    expect(ws.getColumn(3).numFmt).toBe("#,##0.00");
    expect(ws.getRow(header + 3).getCell(1).value).toBe("Total");
  });

  it("PDF renders (Bangla and Latin runs)", async () => {
    const bytes = await writePdf({
      ...table,
      rows: Array.from({ length: 120 }, () => table.rows[0]!),
    });
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(bytes.length).toBeGreaterThan(5000);
  });

  it("splits text by script", () => {
    expect(scriptRuns("Dr রহিম 12")).toEqual([
      { text: "Dr ", bengali: false },
      { text: "রহিম", bengali: true },
      { text: " 12", bengali: false },
    ]);
  });
});

describe("exporter registry", () => {
  const has = (messages: unknown, key: string) =>
    typeof key
      .split(".")
      .reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], messages) ===
    "string";
  it("every title and column header is translated in en and bn", async () => {
    const { EXPORTERS } = await import("./registry");
    const missing: string[] = [];
    for (const [k, e] of Object.entries(EXPORTERS))
      for (const key of [e.title, ...e.columns.map((c) => c.header)])
        for (const [name, m] of [
          ["en", en],
          ["bn", bn],
        ] as const)
          if (!has(m, key)) missing.push(`${name}:${k}:${key}`);
    expect(missing).toEqual([]);
  });
});
