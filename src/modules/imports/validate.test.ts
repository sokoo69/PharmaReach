import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { IMPORT_COLUMNS, TEMPLATE_EXAMPLE } from "./columns";
import { parseImportCsv } from "./parse";
import {
  dedupeKey,
  normalizeDate,
  parseHours,
  saleKey,
  validateRows,
  type ImportContext,
} from "./validate";

const ctx = (over: Partial<ImportContext> = {}): ImportContext => ({
  territories: new Map([
    ["T-001", { id: "t1", inScope: true }],
    ["T-002", { id: "t2", inScope: false }],
  ]),
  existingKeys: new Set([dedupeKey("t1", "Dr. Existing")]),
  canCredit: false,
  ...over,
});

const doctorCsv = (rows: Record<string, string>[]) =>
  toCsv([
    [...IMPORT_COLUMNS.DOCTOR],
    ...rows.map((r) => IMPORT_COLUMNS.DOCTOR.map((c) => r[c] ?? "")),
  ]);
const doc = (over: Record<string, string> = {}) => ({ ...TEMPLATE_EXAMPLE.DOCTOR, ...over });
const errorsOf = (rows: ReturnType<typeof validateRows>) =>
  rows.map((r) => r.errors.map((e) => `${e.column}:${e.code}`));

describe("parseImportCsv", () => {
  it("reads the template (BOM, quoted cells) with spreadsheet row numbers", () => {
    const rows = parseImportCsv("DOCTOR", doctorCsv([doc(), doc({ name: "Dr. Two" })]));
    expect(rows.map((r) => r.row)).toEqual([2, 3]);
    expect(rows[0].values.degree).toBe("MBBS, FCPS (Medicine)");
  });

  it("matches headers case-insensitively, ignores extra columns and keeps row numbers over blank lines", () => {
    const text =
      "Name;Specialty;Degree;CLASS;Territory Code;Chamber_Name;chamber_lat;chamber_lng;notes\n\nDr X;Medicine;MBBS;a;t-001;C1;23.7;90.4;hello\n";
    const [row] = parseImportCsv("DOCTOR", text);
    expect(row.row).toBe(3);
    expect(row.values).toMatchObject({ name: "Dr X", class: "a", territory_code: "t-001" });
    expect(row.values).not.toHaveProperty("notes");
  });

  it("rejects files with missing required columns, no data, or too many rows", () => {
    expect(() => parseImportCsv("PHARMACY", "name,lat\nA,23")).toThrow(
      expect.objectContaining({
        details: { reason: "missing_columns", columns: ["territory_code", "lng"] },
      }),
    );
    expect(() => parseImportCsv("PHARMACY", "name,territory_code,lat,lng\n")).toThrow(
      expect.objectContaining({ details: { reason: "empty_file" } }),
    );
    const big = "name,territory_code,lat,lng\n" + "a,T,1,1\n".repeat(5001);
    expect(() => parseImportCsv("PHARMACY", big)).toThrow(
      expect.objectContaining({ details: expect.objectContaining({ reason: "too_many_rows" }) }),
    );
  });

  it("rejects UTF-16 and binary files instead of storing garbled text", () => {
    const utf16 = [..."name,territory_code,lat,lng\nA,T,23,90\n"].map((c) => `${c}\0`).join("");
    expect(() => parseImportCsv("PHARMACY", utf16)).toThrow(
      expect.objectContaining({ details: { reason: "not_csv" } }),
    );
  });
});

describe("field helpers", () => {
  it("accepts ISO and Bangladeshi day-first dates", () => {
    expect(
      ["1975-03-14", "14/03/1975", "4-3-1975", "", "1975-02-30", "13/31/1975"].map(normalizeDate),
    ).toEqual(["1975-03-14", "1975-03-14", "1975-03-04", "", null, null]);
  });

  it("parses visiting hours and rejects unknown days or shapes", () => {
    expect(parseHours("sat, mon 9:00-13:00; FRI 17:00 - 21:00")).toEqual([
      { days: ["SAT", "MON"], from: "09:00", to: "13:00" },
      { days: ["FRI"], from: "17:00", to: "21:00" },
    ]);
    expect(parseHours("")).toEqual([]);
    expect(parseHours("Saturday 9:00-13:00")).toBeNull();
    expect(parseHours("SAT 9-13")).toBeNull();
  });
});

describe("validateRows (doctors)", () => {
  const run = (rows: Record<string, string>[], c = ctx()) =>
    validateRows("DOCTOR", parseImportCsv("DOCTOR", doctorCsv(rows)), c);

  it("accepts the template row and resolves the territory code", () => {
    const [r] = run([doc({ territory_code: "t-001", class: "b" })]);
    expect(r.errors).toEqual([]);
    expect(r.record).toMatchObject({
      type: "DOCTOR",
      data: { territoryId: "t1", doctorClass: "B" },
    });
  });

  it("reports one error per column with a useful code", () => {
    const rows = run([
      doc({
        territory_code: "NOPE",
        class: "",
        chamber_lat: "abc",
        birthday: "31/02/1980",
        chamber_hours: "daily",
      }),
      doc({ territory_code: "T-002" }),
      doc({ chamber_lat: "51.5", chamber_lng: "-0.12" }),
    ]);
    expect(errorsOf(rows)).toEqual([
      [
        "territory_code:unknown_territory",
        "birthday:invalid_date",
        "chamber_hours:invalid_hours",
        "class:required",
        "chamber_lat:invalid",
      ],
      ["territory_code:out_of_scope"],
      ["chamber_lat:invalid", "chamber_lng:invalid"],
    ]);
    expect(rows.every((r) => r.record === null)).toBe(true);
  });

  it("flags duplicates against the DB and within the file", () => {
    const rows = run([
      doc({ name: "dr.  existing" }),
      doc({ name: "Dr New" }),
      doc({ name: "DR NEW" }),
    ]);
    expect(errorsOf(rows)).toEqual([["name:duplicate_existing"], [], ["name:duplicate_in_file"]]);
  });
});

describe("validateRows (pharmacies)", () => {
  const csv = (rows: Record<string, string>[]) =>
    toCsv([
      [...IMPORT_COLUMNS.PHARMACY],
      ...rows.map((r) => IMPORT_COLUMNS.PHARMACY.map((c) => r[c] ?? "")),
    ]);
  const ph = (over: Record<string, string> = {}) => ({ ...TEMPLATE_EXAMPLE.PHARMACY, ...over });
  const run = (rows: Record<string, string>[], c = ctx()) =>
    validateRows("PHARMACY", parseImportCsv("PHARMACY", csv(rows)), c);

  it("keeps default credit terms for users without pharmacy:credit", () => {
    const rows = run([
      ph(),
      ph({ name: "Pharma B", credit_limit: "", status: "" }),
      ph({ name: "Pharma C", credit_limit: "5000", status: "blocked" }),
    ]);
    expect(errorsOf(rows)).toEqual([
      [],
      [],
      ["credit_limit:credit_forbidden", "status:credit_forbidden"],
    ]);
    expect(rows[1].record).toMatchObject({
      data: { phone: "+8801712345678", creditLimit: undefined },
    });
  });

  it("lets credit managers set terms, still validating them", () => {
    const rows = run(
      [
        ph({ credit_limit: "5000.50", status: "blocked" }),
        ph({ name: "Pharma X", credit_limit: "-1", status: "OPEN" }),
      ],
      ctx({ canCredit: true }),
    );
    expect(errorsOf(rows)).toEqual([[], ["credit_limit:invalid", "status:invalid"]]);
    expect(rows[0].record).toMatchObject({ data: { creditLimit: "5000.50", status: "BLOCKED" } });
  });
});

describe("validateRows: SALES", () => {
  const salesCtx = (over: Partial<ImportContext> = {}) =>
    ctx({
      existingKeys: new Set([saleKey("INV-OLD", "p1")]),
      distributors: new Map([["D-001", "d1"]]),
      products: new Map([["NAPA500", { id: "p1", price: "1.20" }]]),
      today: "2026-12-07",
      ...over,
    });
  const sale = (over: Record<string, string> = {}) => ({
    row: 2,
    values: { ...TEMPLATE_EXAMPLE.SALES, ...over },
  });

  it("accepts the template row; empty value = qty × trade price, exact", () => {
    const [r] = validateRows("SALES", [sale()], salesCtx());
    expect(r.errors).toEqual([]);
    expect(r.record).toEqual({
      type: "SALES",
      data: {
        invoiceNo: "INV-2026-00123",
        invoiceDate: "2026-12-01",
        distributorId: "d1",
        territoryId: "t1",
        productId: "p1",
        qty: 1200,
        value: "1440.00",
      },
    });
  });

  it("keeps a given value (thousand separators allowed) and DD/MM/YYYY dates", () => {
    const [r] = validateRows(
      "SALES",
      [sale({ value: "1,500.5", invoice_date: "05/12/2026", product_code: "napa500" })],
      salesCtx(),
    );
    expect(r.record?.data).toMatchObject({ value: "1500.50", invoiceDate: "2026-12-05" });
  });

  it("reports unknown codes, bad qty, future and bad dates, out-of-scope territory", () => {
    const rows = validateRows(
      "SALES",
      [
        sale({ distributor_code: "D-404", product_code: "X" }),
        sale({ qty: "0" }),
        sale({ qty: "1.5", value: "abc" }),
        sale({ invoice_date: "2026-12-08" }),
        sale({ invoice_date: "31/02/2026" }),
        sale({ territory_code: "T-002" }),
        sale({ invoice_no: "" }),
      ],
      salesCtx(),
    );
    expect(errorsOf(rows)).toEqual([
      ["distributor_code:unknown_distributor", "product_code:unknown_product"],
      ["qty:invalid"],
      ["qty:invalid", "value:invalid"],
      ["invoice_date:future_date"],
      ["invoice_date:invalid_date"],
      ["territory_code:out_of_scope"],
      ["invoice_no:required"],
    ]);
    expect(rows.every((r) => r.record === null)).toBe(true);
  });

  it("refuses a product already imported on the invoice, or repeated in the file", () => {
    const rows = validateRows(
      "SALES",
      [sale({ invoice_no: "inv-old" }), sale(), sale({ qty: "5" })],
      salesCtx(),
    );
    expect(errorsOf(rows)).toEqual([
      ["invoice_no:duplicate_existing"],
      [],
      ["invoice_no:duplicate_in_file"],
    ]);
  });

  it("parses the SALES template header", () => {
    const text = toCsv([
      [...IMPORT_COLUMNS.SALES],
      IMPORT_COLUMNS.SALES.map((c) => TEMPLATE_EXAMPLE.SALES[c]),
    ]);
    expect(parseImportCsv("SALES", text)[0].values.invoice_no).toBe("INV-2026-00123");
  });
});
