import { EXPORT_KEYS } from "@/modules/exports/registry";
import { REPORT_KEYS } from "@/modules/reports/schema";
import type { Company, Ids } from "./company";
import type { Route } from "./routes";

export type Read = {
  name: string;
  params?: Record<string, string>;
  query: Record<string, string>;
  as?: "DISTRIBUTOR";
};

/** Every list and report of the API, with filters that show everything. */
export function reads(c: Company, routes: Route[]): Read[] {
  const { month, today } = c.ids;
  const from = `${month}-01`;
  const days = { from: `${c.ctx.today.slice(0, 4)}-01-01`, to: today };
  const monthly = new Set(["attendance/monthly", "achievement", "leaderboard"]);
  const single = /\[/;
  const skip = new Set([
    "GET dashboard/live/stream", // an open stream: own test
    "GET targets", // month is 1..12 there
    "GET sales/primary",
    "GET expenses",
    "GET dcr",
    "GET dcr/daily",
    "GET visit-risks",
  ]);
  const lists = routes
    .filter((r) => r.method === "GET" && !single.test(r.path))
    .filter((r) => !r.path.startsWith("super/") && !skip.has(r.name))
    .map((r) => ({
      name: r.name,
      // The portal shows the signed-in distributor's own depot.
      ...(r.path.startsWith("portal/") ? { as: "DISTRIBUTOR" as const } : {}),
      query: {
        month,
        day: today,
        type: "DOCTOR",
        pageSize: "100",
        basis: "SECONDARY",
        level: "MPO",
        ...(monthly.has(r.path) ? {} : { from, to: today }),
      } as Record<string, string>,
    }));
  const year = month.slice(0, 4);
  return [
    ...lists,
    { name: "GET targets", query: { year, type: "PRIMARY", pageSize: "100" } },
    { name: "GET sales/primary", query: { pageSize: "100" } },
    { name: "GET expenses", query: { pageSize: "100" } },
    { name: "GET dcr", query: { pageSize: "100" } },
    { name: "GET dcr/daily", query: { userId: c.ids.mpo, date: c.ids.today } },
    { name: "GET visit-risks", query: { pageSize: "100" } },
    { name: "GET tour-plans/my/[month]", params: { month }, query: {} },
    ...REPORT_KEYS.map((key) => ({ name: "GET reports/[key]", params: { key }, query: days })),
    ...EXPORT_KEYS.map((key) => ({
      name: "GET exports/[key]",
      params: { key },
      query: {
        ...(key.startsWith("report.") ? days : {}),
        ...(/attendance|expense/.test(key) && !key.startsWith("report.") ? { month } : {}),
        format: "CSV",
      } as Record<string, string>,
    })),
  ];
}

/** Single records by id: path → the victim's id. */
export const ITEMS: Record<string, keyof Ids> = {
  "org-nodes/[id]": "territory",
  "users/[id]": "mpo",
  "users/[id]/assignments": "mpo",
  "roles/[id]": "customRole",
  "doctors/[id]": "doctor",
  "doctors/[id]/samples": "doctor",
  "pharmacies/[id]": "pharmacy",
  "products/[id]": "product",
  "depots/[id]": "depot",
  "distributors/[id]": "distributor",
  "distributors/[id]/users": "distributor",
  "inventory/stock/[id]/movements": "stockItem",
  "orders/[id]": "deliveredOrder",
  "orders/[id]/dispatch-preview": "confirmedOrder",
  "returns/[id]": "returnClaim",
  "dues/[pharmacyId]": "pharmacy",
  "dcr/[id]": "visit",
  "dcr/[id]/photo": "visit",
  "tour-plans/[id]": "tourPlan",
  "plan-deviation/[userId]/[month]": "mpo",
  "imports/[id]": "importJob",
  "imports/[id]/errors": "importJob",
  "exports/jobs/[id]": "exportJob",
  "exports/jobs/[id]/download": "exportJob",
};
