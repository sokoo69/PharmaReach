/**
 * CSV for spreadsheet apps. Quotes cells with separators/quotes/newlines, and prefixes cells that
 * start with = + - @ (or tab/CR) with ' so user text can never run as a formula (CSV injection).
 * The BOM makes Excel read UTF-8 (Bangla) correctly.
 */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (raw: string) => {
    const v = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  };
  return "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
}
