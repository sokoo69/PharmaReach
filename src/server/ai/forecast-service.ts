/** Territory sales forecast for managers. Worked out on request: it is one grouped query. */
import { Prisma } from "@/generated/prisma/client";
import type { SessionUser } from "@/lib/api";
import { dayToDate, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { paisaToTaka } from "@/lib/money";
import { getTenantId } from "@/lib/tenant-context";
import { viewTerritories } from "@/modules/dashboards/service";
import type { Basis, ForecastDto, ForecastQuery } from "@/modules/forecast/schema";
import { addMonths } from "@/modules/tour-plans/rules";
import { forecastSales, HORIZON } from "./forecast";

/** Complete months looked at: three years, so every calendar month is seen at least twice. */
const HISTORY_MONTHS = 36;
const CHART_MONTHS = 12;
const ZERO = BigInt(0);
const TAKA = BigInt(100);

type MonthSales = { territoryId: string; month: string; paisa: bigint };

/** Sales per territory and Dhaka month since the first day of `from`. */
async function monthlySales(
  basis: Basis,
  territoryIds: readonly string[],
  from: string,
): Promise<MonthSales[]> {
  if (!territoryIds.length) return [];
  // Raw SQL is not tenant-scoped by the db helper: filter on tenantId explicitly.
  const scope = Prisma.sql`"tenantId" = ${getTenantId()} AND "territoryId" IN (${Prisma.join([...territoryIds])})`;
  return basis === "SECONDARY"
    ? // orderedAt holds UTC without saying so: name UTC first, then convert.
      db.$queryRaw<MonthSales[]>`
        SELECT "territoryId",
               to_char("orderedAt" AT TIME ZONE 'UTC' AT TIME ZONE 'Asia/Dhaka', 'YYYY-MM') AS month,
               (SUM("total") * 100)::bigint AS paisa
        FROM "Order"
        WHERE ${scope} AND "status" = 'DELIVERED' AND "orderedAt" >= ${dhakaDayStart(`${from}-01`)}
        GROUP BY 1, 2`
    : db.$queryRaw<MonthSales[]>`
        SELECT "territoryId",
               to_char("invoiceDate", 'YYYY-MM') AS month,
               (SUM("value") * 100)::bigint AS paisa
        FROM "SalesImport"
        WHERE ${scope} AND "invoiceDate" >= ${dayToDate(`${from}-01`)}
        GROUP BY 1, 2`;
}

/** Paisa as whole taka, half up: more digits would promise too much. */
const wholeTaka = (paisa: bigint) => ((paisa + TAKA / BigInt(2)) / TAKA) * TAKA;

export async function salesForecast(
  viewer: SessionUser,
  { basis, node }: ForecastQuery,
  now: Date = new Date(),
): Promise<ForecastDto> {
  const current = dhakaDate(now).slice(0, 7);
  const past = Array.from({ length: HISTORY_MONTHS }, (_, i) =>
    addMonths(current, i - HISTORY_MONTHS),
  );
  const { territoryIds } = await viewTerritories(viewer, node);
  const territories = await db.orgNode.findMany({
    where: {
      type: "TERRITORY",
      deletedAt: null,
      ...(territoryIds && { id: { in: territoryIds } }),
    },
    select: { id: true, code: true, name: true, parent: { select: { code: true } } },
    orderBy: { code: "asc" },
  });
  const sales = await monthlySales(
    basis,
    territories.map((t) => t.id),
    past[0]!,
  );
  const byKey = new Map(sales.map((s) => [`${s.territoryId} ${s.month}`, s.paisa]));
  const sold = (territoryId: string, month: string) => byKey.get(`${territoryId} ${month}`) ?? ZERO;
  const last = past[past.length - 1]!;

  const results = territories.map((t) => {
    const f = forecastSales(past.map((m) => sold(t.id, m)));
    return { t, f, next: f ? f.next.map(wholeTaka) : null };
  });
  const totalOf = (month: string) => results.reduce((s, r) => s + sold(r.t.id, month), ZERO);
  const three = (xs: readonly bigint[]) =>
    [xs[0]!, xs[1]!, xs[2]!].map(paisaToTaka) as [string, string, string];
  const ahead = Array.from({ length: HORIZON }, (_, h) =>
    results.reduce((s, r) => s + (r.next?.[h] ?? ZERO), ZERO),
  );
  return {
    basis,
    months: [current, addMonths(current, 1), addMonths(current, 2)],
    rows: results.map(({ t, f, next }) => ({
      id: t.id,
      code: t.code,
      name: t.name,
      area: t.parent?.code ?? null,
      lastMonth: paisaToTaka(sold(t.id, last)),
      soFar: paisaToTaka(sold(t.id, current)),
      next: next && three(next),
      seasonal: f?.seasonal ?? false,
      errorPct: f?.errorPct ?? null,
    })),
    total: {
      lastMonth: paisaToTaka(totalOf(last)),
      soFar: paisaToTaka(totalOf(current)),
      next: three(ahead),
      without: results.filter((r) => !r.next).length,
    },
    history: past
      .slice(-CHART_MONTHS)
      .map((month) => ({ month, value: paisaToTaka(totalOf(month)) })),
  };
}
