import type { ImportType } from "./schema";

/**
 * CSV columns per import type. Headers are a file format (fixed, English, snake_case), matched
 * case-insensitively; extra columns are ignored. The template has the header and one example row.
 */
export const IMPORT_COLUMNS = {
  DOCTOR: [
    "name",
    "specialty",
    "degree",
    "class",
    "territory_code",
    "birthday",
    "anniversary",
    "chamber_name",
    "chamber_address",
    "chamber_lat",
    "chamber_lng",
    "chamber_hours",
  ],
  PHARMACY: [
    "name",
    "owner_name",
    "phone",
    "address",
    "territory_code",
    "lat",
    "lng",
    "credit_limit",
    "status",
  ],
  /** Primary sales: one distributor invoice line per row. value empty = qty × trade price. */
  SALES: [
    "invoice_no",
    "invoice_date",
    "distributor_code",
    "territory_code",
    "product_code",
    "qty",
    "value",
  ],
} as const satisfies Record<ImportType, readonly string[]>;

export type ImportColumn = (typeof IMPORT_COLUMNS)[ImportType][number];

export const REQUIRED_COLUMNS: Record<ImportType, readonly ImportColumn[]> = {
  DOCTOR: [
    "name",
    "specialty",
    "degree",
    "class",
    "territory_code",
    "chamber_name",
    "chamber_lat",
    "chamber_lng",
  ],
  PHARMACY: ["name", "territory_code", "lat", "lng"],
  SALES: [
    "invoice_no",
    "invoice_date",
    "distributor_code",
    "territory_code",
    "product_code",
    "qty",
  ],
};

export const TEMPLATE_EXAMPLE: Record<ImportType, Record<string, string>> = {
  DOCTOR: {
    name: "Dr. Abdur Rahim",
    specialty: "Medicine",
    degree: "MBBS, FCPS (Medicine)",
    class: "A",
    territory_code: "T-001",
    birthday: "1975-03-14",
    anniversary: "",
    chamber_name: "Popular Diagnostic, Dhanmondi",
    chamber_address: "House 16, Road 2, Dhanmondi, Dhaka",
    chamber_lat: "23.738900",
    chamber_lng: "90.383100",
    chamber_hours: "SAT,SUN,MON,TUE,WED 17:00-21:00; FRI 10:00-13:00",
  },
  PHARMACY: {
    name: "Lazz Pharma",
    owner_name: "Md. Karim",
    phone: "01712345678",
    address: "64/3 Lake Circus, Kalabagan, Dhaka",
    territory_code: "T-001",
    lat: "23.751600",
    lng: "90.390600",
    credit_limit: "0",
    status: "ACTIVE",
  },
  SALES: {
    invoice_no: "INV-2026-00123",
    invoice_date: "2026-12-01",
    distributor_code: "D-001",
    territory_code: "T-001",
    product_code: "NAPA500",
    qty: "1200",
    value: "",
  },
};

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
