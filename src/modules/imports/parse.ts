import Papa from "papaparse";
import { AppError } from "@/lib/errors";
import { IMPORT_COLUMNS, MAX_IMPORT_BYTES, MAX_IMPORT_ROWS, REQUIRED_COLUMNS } from "./columns";
import type { ImportType } from "./schema";

export type ParsedRow = { row: number; values: Record<string, string> };

const fileError = (reason: string, details: Record<string, unknown> = {}) =>
  new AppError("VALIDATION", `Import file rejected: ${reason}`, { reason, ...details });

/**
 * Parses CSV text (UTF-8, BOM ok, comma / semicolon / tab) into rows keyed by our column names.
 * Headers match case-insensitively; unknown columns are dropped; blank lines are skipped.
 * `row` is the spreadsheet row number (header = 1), so users can find it in Excel.
 */
export function parseImportCsv(type: ImportType, text: string, bytes = text.length): ParsedRow[] {
  if (bytes > MAX_IMPORT_BYTES) throw fileError("file_too_large", { maxBytes: MAX_IMPORT_BYTES });

  // A NUL means UTF-16 or a binary file: its text would be stored garbled (or refused by the DB).
  if (text.includes("\0")) throw fileError("not_csv");

  // Blank lines are kept while parsing and dropped below, so row numbers match the spreadsheet.
  const parsed = Papa.parse<string[]>(text.replace(/^﻿/, ""), {
    skipEmptyLines: false,
    delimiter: "",
    delimitersToGuess: [",", ";", "\t"],
  });
  const [header, ...lines] = parsed.data;
  const isBlank = (cells: string[]) => cells.every((c) => c.trim() === "");
  const body = lines
    .map((cells, i) => ({ cells, row: i + 2 }))
    .filter(({ cells }) => !isBlank(cells));
  if (!header || isBlank(header) || body.length === 0) throw fileError("empty_file");
  if (body.length > MAX_IMPORT_ROWS) throw fileError("too_many_rows", { maxRows: MAX_IMPORT_ROWS });

  const known = new Set<string>(IMPORT_COLUMNS[type]);
  const index = header.map((h) => {
    const key = h.trim().toLowerCase().replace(/\s+/g, "_");
    return known.has(key) ? key : null;
  });
  const present = new Set(index.filter(Boolean));
  const missing = REQUIRED_COLUMNS[type].filter((c) => !present.has(c));
  if (missing.length) throw fileError("missing_columns", { columns: missing });

  return body.map(({ cells, row }) => {
    const values: Record<string, string> = {};
    index.forEach((key, col) => {
      if (key) values[key] = (cells[col] ?? "").trim();
    });
    return { row, values };
  });
}
