/**
 * Row validation for imports. Pure (no I/O): the caller passes a context built from the DB, so the
 * same rules run at upload (preview) and again in the worker just before inserting.
 */
import type { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import {
  doctorInputSchema,
  WEEKDAYS,
  type DoctorData,
  type Weekday,
} from "@/modules/doctors/schema";
import { amountSchema } from "@/lib/money";
import { fromPaisa, toPaisa } from "@/modules/orders/rules";
import { pharmacyInputSchema, type PharmacyData } from "@/modules/pharmacies/schema";
import type { ParsedRow } from "./parse";
import type { ImportRow, ImportType, RowError } from "./schema";

export type ImportContext = {
  /** Territory code (upper case) → id and whether the uploader may use it. */
  territories: ReadonlyMap<string, { id: string; inScope: boolean }>;
  /** dedupeKey() of records that already exist (not deleted). */
  existingKeys: ReadonlySet<string>;
  /** Uploader holds pharmacy:credit (credit limit / status other than the defaults). */
  canCredit: boolean;
  /** SALES: distributor code (upper case) → id. */
  distributors?: ReadonlyMap<string, string>;
  /** SALES: product code (upper case) → id and trade price (decimal string). */
  products?: ReadonlyMap<string, { id: string; price: string }>;
  /** SALES: Dhaka today; invoices cannot be dated later. */
  today?: string;
};

/** A primary-sale line ready to insert. */
export type SaleData = {
  invoiceNo: string;
  invoiceDate: string;
  distributorId: string;
  territoryId: string;
  productId: string;
  qty: number;
  value: string;
};

export type ValidRecord =
  | { type: "DOCTOR"; data: DoctorData }
  | { type: "PHARMACY"; data: PharmacyData }
  | { type: "SALES"; data: SaleData };
export type ValidatedRow = ImportRow & { record: ValidRecord | null };

/** Same name (case/space-insensitive) in the same territory = duplicate. */
export const dedupeKey = (territoryId: string, name: string) =>
  `${territoryId}|${name.trim().toLowerCase().replace(/\s+/g, " ")}`;

/** Sales: the same product on the same invoice (case-insensitive) = duplicate. */
export const saleKey = (invoiceNo: string, productId: string) =>
  `${invoiceNo.trim().toUpperCase()}|${productId}`;

const recordKey = (r: ValidRecord) =>
  r.type === "SALES"
    ? saleKey(r.data.invoiceNo, r.data.productId)
    : dedupeKey(r.data.territoryId, r.data.name);

/** "YYYY-MM-DD" or Bangladeshi "DD/MM/YYYY" (also D/M/YYYY, with - or .). "" → "". */
export function normalizeDate(raw: string): string | null {
  const v = raw.trim();
  if (!v) return "";
  if (isIsoDay(v)) return v;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isIsoDay(iso) ? iso : null;
}

/** "SAT,MON 17:00-21:00; FRI 10:00-13:00" → slots (validated further by the doctor schema). */
export function parseHours(raw: string): { days: Weekday[]; from: string; to: string }[] | null {
  if (!raw.trim()) return [];
  const slots = [];
  for (const part of raw
    .split(";")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const m = /^([A-Za-z,\s]+?)\s+(\d{1,2}:\d{2})\s*-\s*(\d{1,2}:\d{2})$/.exec(part);
    if (!m) return null;
    const days = m[1].split(",").map((d) => d.trim().toUpperCase());
    if (
      !days.length ||
      !days.every((d): d is Weekday => (WEEKDAYS as readonly string[]).includes(d))
    ) {
      return null;
    }
    const pad = (t: string) => t.padStart(5, "0");
    slots.push({ days: days as Weekday[], from: pad(m[2]), to: pad(m[3]) });
  }
  return slots;
}

const num = (v: string | undefined) => (v && v.trim() !== "" ? Number(v) : Number.NaN);

/** zod issue path → CSV column. */
const DOCTOR_PATHS: Record<string, string> = {
  name: "name",
  specialty: "specialty",
  degree: "degree",
  doctorClass: "class",
  birthday: "birthday",
  anniversary: "anniversary",
  territoryId: "territory_code",
  "chambers.0.name": "chamber_name",
  "chambers.0.address": "chamber_address",
  "chambers.0.lat": "chamber_lat",
  "chambers.0.lng": "chamber_lng",
  "chambers.0.hours": "chamber_hours",
};
const PHARMACY_PATHS: Record<string, string> = {
  name: "name",
  ownerName: "owner_name",
  phone: "phone",
  address: "address",
  territoryId: "territory_code",
  lat: "lat",
  lng: "lng",
  creditLimit: "credit_limit",
  status: "status",
};

function zodErrors(
  issues: z.core.$ZodIssue[],
  paths: Record<string, string>,
  values: Record<string, string>,
): RowError[] {
  const out = new Map<string, RowError>();
  for (const issue of issues) {
    const path = issue.path.map(String);
    // Longest known prefix wins (e.g. chambers.0.hours.1.to → chamber_hours).
    let column = "name";
    for (let n = path.length; n > 0; n--) {
      const hit = paths[path.slice(0, n).join(".")];
      if (hit) {
        column = hit;
        break;
      }
    }
    if (!out.has(column)) {
      out.set(column, { column, code: (values[column] ?? "") === "" ? "required" : "invalid" });
    }
  }
  return [...out.values()];
}

function resolveTerritory(code: string, ctx: ImportContext, errors: RowError[]): string {
  if (!code) return "";
  const hit = ctx.territories.get(code.toUpperCase());
  if (!hit) errors.push({ column: "territory_code", code: "unknown_territory" });
  else if (!hit.inScope) errors.push({ column: "territory_code", code: "out_of_scope" });
  return hit?.inScope ? hit.id : "";
}

function validateDoctor(v: Record<string, string>, ctx: ImportContext) {
  const errors: RowError[] = [];
  const territoryId = resolveTerritory(v.territory_code ?? "", ctx, errors);
  const birthday = normalizeDate(v.birthday ?? "");
  const anniversary = normalizeDate(v.anniversary ?? "");
  if (birthday === null) errors.push({ column: "birthday", code: "invalid_date" });
  if (anniversary === null) errors.push({ column: "anniversary", code: "invalid_date" });
  const hours = parseHours(v.chamber_hours ?? "");
  if (hours === null) errors.push({ column: "chamber_hours", code: "invalid_hours" });

  const parsed = doctorInputSchema.safeParse({
    name: v.name ?? "",
    specialty: v.specialty ?? "",
    degree: v.degree ?? "",
    doctorClass: (v.class ?? "").toUpperCase(),
    birthday: birthday ?? "",
    anniversary: anniversary ?? "",
    territoryId: territoryId || "-",
    chambers: [
      {
        name: v.chamber_name ?? "",
        address: v.chamber_address ?? "",
        lat: num(v.chamber_lat),
        lng: num(v.chamber_lng),
        hours: hours ?? [],
      },
    ],
  });
  if (!parsed.success) {
    const seen = new Set(errors.map((e) => e.column));
    errors.push(
      ...zodErrors(parsed.error.issues, DOCTOR_PATHS, v).filter((e) => !seen.has(e.column)),
    );
  }
  const record: ValidRecord | null =
    parsed.success && !errors.length ? { type: "DOCTOR", data: parsed.data } : null;
  return { errors, record };
}

function validatePharmacy(v: Record<string, string>, ctx: ImportContext) {
  const errors: RowError[] = [];
  const territoryId = resolveTerritory(v.territory_code ?? "", ctx, errors);
  const creditLimit = v.credit_limit?.trim() || undefined;
  const status = v.status?.trim().toUpperCase() || undefined;
  if (!ctx.canCredit) {
    if (creditLimit !== undefined && Number(creditLimit) !== 0) {
      errors.push({ column: "credit_limit", code: "credit_forbidden" });
    }
    if (status !== undefined && status !== "ACTIVE") {
      errors.push({ column: "status", code: "credit_forbidden" });
    }
  }
  const parsed = pharmacyInputSchema.safeParse({
    name: v.name ?? "",
    ownerName: v.owner_name ?? "",
    phone: v.phone ?? "",
    address: v.address ?? "",
    lat: num(v.lat),
    lng: num(v.lng),
    territoryId: territoryId || "-",
    creditLimit,
    status,
  });
  if (!parsed.success) {
    const seen = new Set(errors.map((e) => e.column));
    errors.push(
      ...zodErrors(parsed.error.issues, PHARMACY_PATHS, v).filter((e) => !seen.has(e.column)),
    );
  }
  const record: ValidRecord | null =
    parsed.success && !errors.length ? { type: "PHARMACY", data: parsed.data } : null;
  return { errors, record };
}

const MAX_SALE_QTY = 10_000_000;

function validateSale(v: Record<string, string>, ctx: ImportContext) {
  const errors: RowError[] = [];
  const invoiceNo = (v.invoice_no ?? "").trim();
  if (!invoiceNo) errors.push({ column: "invoice_no", code: "required" });
  else if (invoiceNo.length > 60) errors.push({ column: "invoice_no", code: "invalid" });

  const invoiceDate = normalizeDate(v.invoice_date ?? "");
  if (invoiceDate === "") errors.push({ column: "invoice_date", code: "required" });
  else if (invoiceDate === null) errors.push({ column: "invoice_date", code: "invalid_date" });
  else if (ctx.today && invoiceDate > ctx.today)
    errors.push({ column: "invoice_date", code: "future_date" });

  const distCode = (v.distributor_code ?? "").trim().toUpperCase();
  const distributorId = distCode ? ctx.distributors?.get(distCode) : undefined;
  if (!distCode) errors.push({ column: "distributor_code", code: "required" });
  else if (!distributorId) errors.push({ column: "distributor_code", code: "unknown_distributor" });

  const territoryCode = (v.territory_code ?? "").trim();
  if (!territoryCode) errors.push({ column: "territory_code", code: "required" });
  const territoryId = resolveTerritory(territoryCode, ctx, errors);

  const productCode = (v.product_code ?? "").trim().toUpperCase();
  const product = productCode ? ctx.products?.get(productCode) : undefined;
  if (!productCode) errors.push({ column: "product_code", code: "required" });
  else if (!product) errors.push({ column: "product_code", code: "unknown_product" });

  const qtyText = (v.qty ?? "").trim();
  const qty = /^\d+$/.test(qtyText) ? Number(qtyText) : Number.NaN;
  if (!qtyText) errors.push({ column: "qty", code: "required" });
  else if (!Number.isSafeInteger(qty) || qty < 1 || qty > MAX_SALE_QTY)
    errors.push({ column: "qty", code: "invalid" });

  // value: the invoice amount; empty = qty × the product's trade price (exact, in paisa).
  let value: string | null = null;
  const valueText = (v.value ?? "").trim().replace(/,/g, "");
  if (valueText) {
    const parsed = amountSchema.safeParse(valueText);
    if (parsed.success) value = fromPaisa(toPaisa(parsed.data));
    else errors.push({ column: "value", code: "invalid" });
  } else if (product && Number.isSafeInteger(qty)) {
    value = fromPaisa(toPaisa(product.price) * qty);
  }

  const record: ValidRecord | null =
    !errors.length && distributorId && product && invoiceDate && value !== null
      ? {
          type: "SALES",
          data: {
            invoiceNo,
            invoiceDate,
            distributorId,
            territoryId,
            productId: product.id,
            qty,
            value,
          },
        }
      : null;
  return { errors, record };
}

/** Validates every row; duplicates are checked against the DB and earlier rows of the same file. */
export function validateRows(
  type: ImportType,
  rows: readonly ParsedRow[],
  ctx: ImportContext,
): ValidatedRow[] {
  const seen = new Set<string>();
  return rows.map(({ row, values }) => {
    const { errors, record } =
      type === "DOCTOR"
        ? validateDoctor(values, ctx)
        : type === "PHARMACY"
          ? validatePharmacy(values, ctx)
          : validateSale(values, ctx);
    if (record) {
      const key = recordKey(record);
      const column = record.type === "SALES" ? "invoice_no" : "name";
      if (ctx.existingKeys.has(key)) errors.push({ column, code: "duplicate_existing" });
      else if (seen.has(key)) errors.push({ column, code: "duplicate_in_file" });
      seen.add(key);
    }
    return { row, values, errors, record: errors.length ? null : record };
  });
}
