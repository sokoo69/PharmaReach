/**
 * Who may call what. Every route file is loaded, so a new route without the wrapper, or one that
 * lets any signed-in user write, fails here until it is looked at.
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { PERMISSIONS, SYSTEM_ROLE_KEYS, SYSTEM_ROLES, type SystemRoleKey } from "@/lib/permissions";
import { call, current } from "./client";
import { loadRoutes, type Route } from "./routes";

vi.hoisted(() => {
  process.env.DATABASE_URL ??= "postgres://nobody:none@127.0.0.1:1/none";
});
vi.mock("@/lib/auth", () => ({ auth: () => Promise.resolve(current.session) }));
vi.mock("next/headers", () => ({
  headers: () => Promise.resolve(new Headers()),
  cookies: () => Promise.resolve(new Map()),
}));
vi.mock("@/lib/rate-limit", () => ({
  consume: () => Promise.resolve({ allowed: true, remaining: 1, retryAfterSec: 1 }),
  reset: () => Promise.resolve(),
}));

const ADMIN = ["SUPER_ADMIN"] as const;
const NATIONAL = ["SUPER_ADMIN", "NATIONAL_SALES_MANAGER"] as const;
const MANAGERS = [...NATIONAL, "REGIONAL_MANAGER", "AREA_MANAGER"] as const;
const DEPOT = ["SUPER_ADMIN", "DEPOT_MANAGER"] as const;
const FIELD = ["SUPER_ADMIN", "MPO"] as const;
const ACCOUNTS = ["SUPER_ADMIN", "ACCOUNTS_HR"] as const;

/** Sensitive routes and exactly the roles that may use them (company admin = SUPER_ADMIN). */
const ALLOWED: Record<string, readonly SystemRoleKey[]> = {
  // Accounts, roles, devices, settings, subscription
  "GET users": [...MANAGERS, "ACCOUNTS_HR"],
  "POST users": ADMIN,
  "PATCH users/[id]": ADMIN,
  "PUT users/[id]/roles": ADMIN,
  "POST users/[id]/assignments": NATIONAL,
  "POST users/[id]/assignments/end": NATIONAL,
  "POST roles": ADMIN,
  "PATCH roles/[id]": ADMIN,
  "DELETE roles/[id]": ADMIN,
  "GET devices": ADMIN,
  "POST devices/[id]/approve": ADMIN,
  "POST devices/[id]/lock": ADMIN,
  "GET settings": ADMIN,
  "PUT settings": ADMIN,
  "GET audit": NATIONAL,
  "GET billing": ADMIN,
  "GET billing/invoices": ADMIN,
  "POST billing/checkout": ADMIN,
  "POST billing/stub": ADMIN,
  "POST billing/payments/[reference]/confirm": ADMIN,
  // Master data
  "POST org-nodes": NATIONAL,
  "PATCH org-nodes/[id]": NATIONAL,
  "DELETE org-nodes/[id]": NATIONAL,
  "DELETE doctors/[id]": ADMIN,
  "DELETE pharmacies/[id]": ADMIN,
  "POST products": ["SUPER_ADMIN", "PRODUCT_MANAGER"],
  "PATCH products/[id]": ["SUPER_ADMIN", "PRODUCT_MANAGER"],
  "DELETE products/[id]": ["SUPER_ADMIN", "PRODUCT_MANAGER"],
  // Money
  "GET dues": [...NATIONAL, "DEPOT_MANAGER", "ACCOUNTS_HR"],
  "POST payments": ACCOUNTS,
  "POST expenses": FIELD,
  "POST expenses/[id]/decision": MANAGERS,
  "POST expenses/reimburse": ACCOUNTS,
  "POST incentives/calculate": [...NATIONAL, "ACCOUNTS_HR"],
  "POST incentives/policy": [...NATIONAL, "ACCOUNTS_HR"],
  "POST incentives/policy/[id]/decision": NATIONAL,
  "POST incentives/period/freeze": [...NATIONAL, "ACCOUNTS_HR"],
  "POST incentives/period/reopen": NATIONAL,
  "POST incentives/period/payout": ACCOUNTS,
  "GET sales/primary": [...NATIONAL, "PRODUCT_MANAGER", "ACCOUNTS_HR"],
  "POST targets": [...NATIONAL, "PRODUCT_MANAGER"],
  // Goods
  "POST inventory/receive": DEPOT,
  "POST inventory/stock/[id]/adjust": DEPOT,
  "POST orders": FIELD,
  "POST orders/[id]/approve": [...MANAGERS, "DEPOT_MANAGER", "ACCOUNTS_HR"],
  "POST orders/[id]/dispatch": DEPOT,
  "POST orders/[id]/deliver": DEPOT,
  "POST returns/[id]/approve": [...NATIONAL, "DEPOT_MANAGER"],
  "POST samples/allocations": [...MANAGERS, "PRODUCT_MANAGER"],
  "POST samples/counts/[id]/decision": MANAGERS,
  // Visits
  "POST dcr/check-in": FIELD,
  "POST dcr/[id]/check-out": FIELD,
  "POST visit-risks/[id]/review": MANAGERS,
  "POST tour-plans/[id]/decision": MANAGERS,
  "POST leave/[id]/decision": [...MANAGERS, "ACCOUNTS_HR"],
  // Distributors see their portal only
  "GET portal/orders": ["SUPER_ADMIN", "DISTRIBUTOR"],
  "POST portal/orders/[id]/deliver": ["SUPER_ADMIN", "DISTRIBUTOR"],
};

/** No permission in the wrapper: the service checks it, because it depends on the input. */
const CHECKED_INSIDE = new Set([
  "GET exports/[key]",
  "GET exports/jobs",
  "GET exports/jobs/[id]",
  "GET exports/jobs/[id]/download",
  "GET imports",
  "GET imports/[id]",
  "GET imports/[id]/errors",
  "GET imports/template",
  "POST imports",
  "POST imports/[id]/confirm",
  "POST sync",
]);

const person = (permissions: readonly string[], extra: object = {}) => ({
  id: "u1",
  tenantId: "t1",
  permissions: [...permissions],
  isSuperAdmin: false,
  deviceKey: null,
  impersonation: null,
  ...extra,
});

let routes: Route[] = [];
const byName = (name: string) => {
  const route = routes.find((r) => r.name === name);
  if (!route) throw new Error(`No such route: ${name}`);
  return route;
};
beforeAll(async () => {
  routes = await loadRoutes();
}, 60_000);

describe("every API route", () => {
  it("goes through a wrapper that checks the session and the permission", () => {
    expect(routes.length).toBeGreaterThan(150);
    expect(routes.filter((r) => !r.handler.access).map((r) => r.name)).toEqual([]);
  });

  it("names its permission, or is on the reviewed list", () => {
    const open = routes.filter((r) => {
      const access = r.handler.access!;
      return access.kind === "tenant" && access.permissions.length === 0;
    });
    expect(new Set(open.map((r) => r.name))).toEqual(CHECKED_INSIDE);
  });

  it("refuses a visitor without a session (401)", async () => {
    for (const r of routes) expect([r.name, (await call(r)).status]).toEqual([r.name, 401]);
  });

  it("refuses a user whose roles give nothing (403)", async () => {
    for (const r of routes) {
      if (CHECKED_INSIDE.has(r.name)) continue;
      const reply = await call(r, { user: person([]) });
      expect([r.name, reply.status, reply.code]).toEqual([r.name, 403, "FORBIDDEN"]);
    }
  });

  it("keeps platform admins out of company routes, and everyone else out of platform routes", async () => {
    const platform = { ...person(PERMISSIONS), tenantId: null, isSuperAdmin: true };
    for (const r of routes) {
      const isSuper = r.handler.access!.kind === "super";
      expect([r.name, isSuper]).toEqual([r.name, r.path.startsWith("super/")]);
      const reply = await call(r, { user: isSuper ? person(PERMISSIONS) : platform });
      expect([r.name, reply.status]).toEqual([r.name, 403]);
    }
  });

  it("refuses every write from another site and during a read-only support view", async () => {
    const support = person(PERMISSIONS, { impersonation: { id: "i1" } });
    for (const r of routes.filter((x) => x.method !== "GET")) {
      const headers = { "sec-fetch-site": "cross-site" };
      const crossSite = await call(r, { user: person(PERMISSIONS), headers });
      expect([r.name, crossSite.message]).toEqual([r.name, "Cross-site request refused"]);
      if (r.handler.access!.kind === "super") continue;
      const readOnly = await call(r, { user: support });
      expect([r.name, readOnly.code]).toEqual([r.name, "READ_ONLY"]);
    }
  });
});

describe("sensitive routes", () => {
  it.each(Object.keys(ALLOWED))("%s", async (name) => {
    const route = byName(name);
    const needs = route.handler.access!.permissions;
    const allowed = SYSTEM_ROLE_KEYS.filter((k) =>
      needs.every((p) => SYSTEM_ROLES[k].permissions.includes(p)),
    );
    expect(new Set(allowed)).toEqual(new Set(ALLOWED[name]));

    for (const role of SYSTEM_ROLE_KEYS.filter((k) => !ALLOWED[name].includes(k))) {
      const reply = await call(route, { user: person(SYSTEM_ROLES[role].permissions) });
      expect([role, reply.status, reply.code]).toEqual([role, 403, "FORBIDDEN"]);
    }
  });

  it("covers every route that decides something or moves money or goods", () => {
    const decides = /\/(decision|approve|payout|reimburse|reopen|freeze|calculate|dispatch)$/;
    const missing = routes
      .filter((r) => r.method !== "GET" && decides.test(r.path))
      .filter((r) => !ALLOWED[r.name])
      .map((r) => r.name);
    expect(missing).toEqual([]);
  });
});
