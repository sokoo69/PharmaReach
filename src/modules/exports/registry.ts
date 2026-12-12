import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import type { LooseTranslator } from "@/lib/i18n/translator";
import { EXPORT_MAX_ROWS } from "@/lib/pagination";
import { PERMS, type Permission } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { monthQuerySchema } from "@/modules/attendance/schema";
import { monthlyAttendance } from "@/modules/attendance/service";
import { countDcrs, exportDcrs } from "@/modules/dcr/query";
import { dcrListQuerySchema } from "@/modules/dcr/schema";
import { doctorListQuerySchema } from "@/modules/doctors/schema";
import { countDoctors, exportDoctors } from "@/modules/doctors/service";
import { summaryQuerySchema } from "@/modules/expenses/schema";
import { expenseSummary } from "@/modules/expenses/service";
import { forecastQuerySchema } from "@/modules/forecast/schema";
import { orderListQuerySchema } from "@/modules/orders/schema";
import { listOrders } from "@/modules/orders/service";
import { pharmacyListQuerySchema } from "@/modules/pharmacies/schema";
import { countPharmacies, exportPharmacies } from "@/modules/pharmacies/service";
import { productListQuerySchema } from "@/modules/products/schema";
import { countProducts, exportProducts } from "@/modules/products/service";
import { REPORTS } from "@/modules/reports/defs";
import {
  REPORT_KEYS,
  reportParamsSchema,
  type Cell,
  type ColumnType,
  type ReportKey,
} from "@/modules/reports/schema";
import { runReport } from "@/modules/reports/service";
import { salesListQuerySchema } from "@/modules/targets/schema";
import { listPrimarySales } from "@/modules/targets/service";
import { salesForecast } from "@/server/ai/forecast-service";

/**
 * Every exportable list and report (docs/ARCHITECTURE.md "Exports"). An exporter parses the same
 * filters as its screen, needs the same permissions, counts first (large exports go to the
 * queue) and produces rows aligned with its columns. Column headers are i18n keys from the root.
 */
export type ExportColumnDef = { header: string; type: ColumnType };
export type ExportData = { rows: Cell[][]; totals?: Cell[] | null; subtitle?: string | null };

export type Exporter = {
  /** All required (the screen's own read permission; report:export for reports and summaries). */
  permissions: Permission[];
  /** i18n key of the file title. */
  title: string;
  columns: ExportColumnDef[];
  parse: (raw: Record<string, unknown>) => Record<string, unknown>;
  /** Rows the export would contain; absent = always small (built directly). */
  count?: (viewer: SessionUser, params: Record<string, unknown>) => Promise<number>;
  build: (
    viewer: SessionUser,
    params: Record<string, unknown>,
    t: LooseTranslator,
  ) => Promise<ExportData>;
};

const dhakaTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Dhaka" }).slice(0, 16) : null;

/** Paginated list services: walk the pages (100 at a time) up to the export cap. */
async function allPages<T>(
  load: (page: number) => Promise<{ items: T[]; total: number }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let page = 1; out.length < EXPORT_MAX_ROWS; page++) {
    const { items, total } = await load(page);
    out.push(...items);
    if (!items.length || out.length >= total) break;
  }
  return out.slice(0, EXPORT_MAX_ROWS);
}

const col = (header: string, type: ColumnType = "text"): ExportColumnDef => ({ header, type });
/** List filters minus paging. */
const filters =
  <S extends z.ZodTypeAny>(schema: S) =>
  (raw: Record<string, unknown>) =>
    schema.parse({ ...raw, page: undefined, pageSize: undefined }) as Record<string, unknown>;

const doctors: Exporter = {
  permissions: [PERMS.doctor.read],
  title: "doctorsPage.title",
  columns: [
    col("doctorsPage.name"),
    col("doctorsPage.specialty"),
    col("doctorsPage.degree"),
    col("doctorsPage.class"),
    col("doctorsPage.territory"),
    col("doctorsPage.birthday"),
    col("doctorsPage.anniversary"),
    col("doctorsPage.chambers"),
  ],
  parse: filters(doctorListQuerySchema),
  count: (v, p) => countDoctors(v, p),
  async build(v, p) {
    const rows = await exportDoctors(v, p);
    return {
      rows: rows.map((d) => [
        d.name,
        d.specialty,
        d.degree,
        d.doctorClass,
        d.territory.code,
        d.birthday,
        d.anniversary,
        d.chambers.map((c) => `${c.name} (${c.lat.toFixed(5)}, ${c.lng.toFixed(5)})`).join("; "),
      ]),
    };
  },
};

const pharmacies: Exporter = {
  permissions: [PERMS.pharmacy.read],
  title: "pharmaciesPage.title",
  columns: [
    col("pharmaciesPage.name"),
    col("pharmaciesPage.ownerName"),
    col("pharmaciesPage.phone"),
    col("pharmaciesPage.address"),
    col("pharmaciesPage.territory"),
    col("pharmaciesPage.status"),
    col("pharmaciesPage.creditLimit", "money"),
    col("pharmaciesPage.dueAmount", "money"),
    col("pharmaciesPage.latitude"),
    col("pharmaciesPage.longitude"),
  ],
  parse: filters(pharmacyListQuerySchema),
  count: (v, p) => countPharmacies(v, p),
  async build(v, p, t) {
    const rows = await exportPharmacies(v, p);
    return {
      rows: rows.map((r) => [
        r.name,
        r.ownerName,
        r.phone,
        r.address,
        r.territory.code,
        t(`pharmaciesPage.statuses.${r.status}`),
        r.creditLimit,
        r.dueAmount,
        r.lat.toFixed(6),
        r.lng.toFixed(6),
      ]),
    };
  },
};

const products: Exporter = {
  permissions: [PERMS.product.read],
  title: "productsPage.title",
  columns: [
    col("productsPage.code"),
    col("productsPage.name"),
    col("productsPage.price", "money"),
    col("productsPage.focus"),
    col("productsPage.literatureUrl"),
  ],
  parse: filters(productListQuerySchema),
  count: (_v, p) => countProducts(p),
  async build(_v, p, t) {
    const rows = await exportProducts(p);
    return {
      rows: rows.map((r) => [
        r.code,
        r.name,
        r.price,
        t(r.isFocus ? "productsPage.yes" : "productsPage.no"),
        r.literatureUrl,
      ]),
    };
  },
};

const dcr: Exporter = {
  permissions: [PERMS.dcr.read],
  title: "dcrList.title",
  columns: [
    col("dcrList.colCheckIn"),
    col("dcrList.colCheckOut"),
    col("dcrList.colPerson"),
    col("dcrList.colKind"),
    col("dcrList.colTarget"),
    col("dcrList.colTerritory"),
    col("dcrList.colValid"),
    col("dcrList.colPlanned"),
    col("dcrList.colProducts", "int"),
    col("dcrList.colPhoto"),
    col("dcrList.colFlagged"),
  ],
  parse: filters(dcrListQuerySchema),
  count: (v, p) => countDcrs(v, p),
  async build(v, p, t) {
    const rows = await exportDcrs(v, p);
    const yn = (b: boolean) => t(b ? "dcrList.yes" : "dcrList.no");
    return {
      rows: rows.map((r) => [
        dhakaTime(r.checkInAt),
        dhakaTime(r.checkOutAt),
        r.mpo,
        t(`dcrList.kinds.${r.target.kind}`),
        r.target.name,
        r.target.territoryCode,
        yn(r.valid),
        yn(r.planned),
        r.productCount,
        yn(r.hasPhoto),
        yn(r.flagged),
      ]),
    };
  },
};

const orderParams = (p: Record<string, unknown>, page: number, pageSize: number) =>
  orderListQuerySchema.parse({ ...p, page, pageSize });

const orders: Exporter = {
  permissions: [PERMS.order.read],
  title: "ordersPage.title",
  columns: [
    col("ordersPage.search"),
    col("ordersPage.orderedAt"),
    col("ordersPage.pharmacy"),
    col("ordersPage.mpo"),
    col("ordersPage.depot"),
    col("ordersPage.statusCol"),
    col("ordersPage.items", "int"),
    col("ordersPage.total", "money"),
  ],
  parse: (raw) => {
    const { page: _p, pageSize: _s, ...rest } = orderListQuerySchema.parse(raw);
    void _p;
    void _s;
    return rest;
  },
  count: async (v, p) => (await listOrders(v, orderParams(p, 1, 1))).total,
  async build(v, p, t) {
    const rows = await allPages((page) => listOrders(v, orderParams(p, page, 100)));
    return {
      rows: rows.map((o) => [
        o.orderNo,
        dhakaTime(o.orderedAt),
        o.pharmacy.name,
        o.mpo.name,
        o.depot.code,
        t(`orders.status.${o.status}`),
        o.items.length,
        o.total,
      ]),
    };
  },
};

const salesParams = (p: Record<string, unknown>, page: number, pageSize: number) =>
  salesListQuerySchema.parse({ ...p, page, pageSize });

const primarySales: Exporter = {
  permissions: [PERMS.sales.read],
  title: "targets.sales.caption",
  columns: [
    col("targets.sales.date"),
    col("targets.sales.invoice"),
    col("targets.sales.distributor"),
    col("targets.sales.territory"),
    col("targets.sales.product"),
    col("targets.sales.qty", "int"),
    col("targets.sales.value", "money"),
  ],
  parse: (raw) => {
    const { page: _p, pageSize: _s, ...rest } = salesListQuerySchema.parse(raw);
    void _p;
    void _s;
    return rest;
  },
  count: async (v, p) => (await listPrimarySales(v, salesParams(p, 1, 1))).total,
  async build(v, p) {
    const rows = await allPages((page) => listPrimarySales(v, salesParams(p, page, 100)));
    return {
      rows: rows.map((s) => [
        s.invoiceDate,
        s.invoiceNo,
        s.distributor.code,
        s.territory.code,
        `${s.product.code} · ${s.product.name}`,
        s.qty,
        s.value,
      ]),
      subtitle: typeof p.month === "string" ? p.month : null,
    };
  },
};

const attendanceMonthly: Exporter = {
  permissions: [PERMS.attendance.read, PERMS.report.export],
  title: "attendance.title",
  columns: [
    col("attendance.person"),
    col("attendance.territory"),
    col("attendance.status.PRESENT", "int"),
    col("attendance.status.LATE", "int"),
    col("attendance.status.ON_LEAVE", "int"),
    col("attendance.status.ABSENT", "int"),
    col("attendance.status.WEEKLY_OFF", "int"),
    col("attendance.workdays", "int"),
  ],
  parse: (raw) => monthQuerySchema.parse(raw),
  async build(v, p) {
    const data = await monthlyAttendance(v, String(p.month), p.userId as string | undefined);
    return {
      subtitle: String(p.month),
      rows: data.rows.map((r) => [
        r.name,
        r.territory?.code ?? null,
        r.counts.PRESENT,
        r.counts.LATE,
        r.counts.ON_LEAVE,
        r.counts.ABSENT,
        r.counts.WEEKLY_OFF,
        r.counts.workdays,
      ]),
    };
  },
};

const expenseSummaryExport: Exporter = {
  permissions: [PERMS.expense.read, PERMS.report.export],
  title: "expenses.summary.caption",
  columns: [
    col("expenses.summary.mpo"),
    col("expenses.summary.territory"),
    col("expenses.summary.days", "int"),
    col("expenses.summary.km", "decimal"),
    col("expenses.summary.da", "money"),
    col("expenses.summary.ta", "money"),
    col("expenses.summary.total", "money"),
    col("expenses.summary.pending", "money"),
    col("expenses.summary.payable", "money"),
    col("expenses.summary.reimbursed", "money"),
    col("expenses.summary.rejected", "int"),
  ],
  parse: (raw) => summaryQuerySchema.parse(raw),
  async build(v, p) {
    const others = can(v, PERMS.expense.approve) || can(v, PERMS.expense.reimburse);
    const data = await expenseSummary(v, String(p.month), others);
    return {
      subtitle: String(p.month),
      rows: data.rows.map((r) => [
        r.mpo.name,
        r.territory,
        r.days,
        r.km,
        r.da,
        r.ta,
        r.total,
        r.pending,
        r.payable,
        r.reimbursed,
        r.counts.REJECTED,
      ]),
    };
  },
};

const salesForecastExport: Exporter = {
  permissions: [PERMS.report.read, PERMS.report.export],
  title: "forecast.title",
  columns: [
    col("forecast.territory"),
    col("forecast.area"),
    col("forecast.lastMonth", "money"),
    col("forecast.soFarThisMonth", "money"),
    col("forecast.thisMonth", "money"),
    col("forecast.nextMonth", "money"),
    col("forecast.monthAfter", "money"),
    col("forecast.errorPct", "pct"),
  ],
  parse: (raw) => forecastQuerySchema.parse(raw),
  async build(v, p, t) {
    const { basis, months, rows, total } = await salesForecast(v, forecastQuerySchema.parse(p));
    return {
      subtitle: `${t(`forecast.bases.${basis}`)} · ${months[0]} – ${months[2]}`,
      rows: rows.map((r) => [
        `${r.code} · ${r.name}`,
        r.area,
        r.lastMonth,
        r.soFar,
        ...(r.next ?? [null, null, null]),
        r.errorPct,
      ]),
      totals: [null, null, total.lastMonth, total.soFar, ...total.next, null],
    };
  },
};

function reportExporter(key: ReportKey): Exporter {
  const def = REPORTS[key];
  return {
    permissions: [PERMS.report.read, PERMS.report.export],
    title: `reports.list.${key}.title`,
    columns: def.columns.map((c) => col(`reports.columns.${c.key}`, c.type)),
    parse: (raw) => reportParamsSchema.parse(raw),
    async build(v, p) {
      const r = await runReport(v, key, reportParamsSchema.parse(p));
      const keys = r.columns.map((c) => c.key);
      return {
        subtitle: `${r.params.from} – ${r.params.to}`,
        rows: r.rows.map((row) => keys.map((k) => row[k] ?? null)),
        totals: r.totals ? keys.map((k) => r.totals![k] ?? null) : null,
      };
    },
  };
}

export const EXPORTERS: Record<string, Exporter> = {
  doctors,
  pharmacies,
  products,
  dcr,
  orders,
  "primary-sales": primarySales,
  "attendance-monthly": attendanceMonthly,
  "expense-summary": expenseSummaryExport,
  "sales-forecast": salesForecastExport,
  ...Object.fromEntries(REPORT_KEYS.map((k) => [`report.${k}`, reportExporter(k)])),
};

export const EXPORT_KEYS = Object.keys(EXPORTERS);
export const exporterFor = (key: string): Exporter | null =>
  Object.prototype.hasOwnProperty.call(EXPORTERS, key) ? EXPORTERS[key]! : null;
