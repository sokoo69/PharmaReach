/** Rules about tenant isolation that can be read from the source itself. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const root = new URL("../../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");
const files = Object.keys(import.meta.glob("/src/**/*.{ts,tsx}"))
  .map((f) => f.slice(1))
  .filter((f) => !/\.test\.ts$|^src\/(generated|tests)\//.test(f));

/** Company-less tables: the companies themselves and the price list. */
const GLOBAL_MODELS = ["Plan", "Tenant"];

/** Who may use the client that sees every company, and why. */
const UNSCOPED: Record<string, string> = {
  "src/lib/db.ts": "defines it",
  "src/lib/audit.ts": "platform entries have no company; tenantId is always written",
  "src/lib/auth.ts": "sign-in: the company is not known yet",
  "src/lib/i18n/actions.ts": "own language, by session user id",
  "src/app/(admin)/settings/security/page.tsx": "own 2FA state, also for super admins",
  "src/modules/auth/service/access.ts": "sign-in",
  "src/modules/auth/service/login.ts": "sign-in",
  "src/modules/auth/service/otp.ts": "sign-in",
  "src/modules/auth/service/two-factor.ts": "own 2FA, also for super admins",
  "src/modules/devices/login.ts": "sign-in; filters on the user's company",
  "src/modules/audit/service.ts": "names of super admins who acted in the company",
  "src/modules/impersonation/service.ts": "super admin",
  "src/modules/platform/health.ts": "super admin",
  "src/modules/platform/service.ts": "super admin",
  "src/modules/tenants/service.ts": "super admin",
  "src/modules/notifications/delivery.ts": "worker: finds due deliveries, then works per company",
  "src/modules/reminders/service.ts": "worker: lists companies",
  "src/modules/stock-alerts/service.ts": "worker: lists companies",
  "src/server/demo/index.ts": "demo data for one given company",
  "src/server/demo/tenant.ts": "creates the demo company",
};

describe("tenant isolation in the source", () => {
  it("every table has tenantId", () => {
    const schema = read("prisma/schema.prisma");
    const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)];
    expect(models.length).toBeGreaterThan(50);
    const without = models.filter(([, , body]) => !/^\s+tenantId\s+String/m.test(body));
    expect(without.map(([, name]) => name).sort()).toEqual(GLOBAL_MODELS);
  });

  it("the unscoped client is used only where reviewed, and never in an API route", () => {
    const used = files.filter((f) => /\bunscopedDb\b/.test(read(f))).sort();
    expect(used).toEqual(Object.keys(UNSCOPED).sort());
    expect(used.filter((f) => f.startsWith("src/app/api/"))).toEqual([]);
  });

  it("nothing else creates a database client", () => {
    const own = files.filter((f) => /new PrismaClient\(|new PrismaPg\(/.test(read(f)));
    expect(own).toEqual(["src/lib/db.ts"]);
  });

  it("raw SQL always filters on the company", () => {
    const open: string[] = [];
    let seen = 0;
    for (const f of files) {
      for (const [, sql] of read(f).matchAll(
        /\$(?:query|execute)Raw(?:<.*>)?`([^;]*?)`(?=[;,)\s])/g,
      )) {
        seen++;
        const scoped =
          sql.includes('"tenantId" =') ||
          /FROM "Tenant" WHERE id =/.test(sql) ||
          // The same condition, kept in a fragment the queries of a file share.
          (sql.includes("WHERE ${scope}") &&
            read(f).includes('const scope = Prisma.sql`"tenantId" = ${getTenantId()}'));
        const harmless = /^SELECT 1$/.test(sql) || f === "src/modules/platform/service.ts";
        if (!scoped && !harmless) open.push(`${f}: ${sql.trim().slice(0, 80)}`);
      }
      expect([f, /RawUnsafe/.test(read(f))]).toEqual([f, false]);
    }
    const all = files.flatMap((f) => read(f).match(/\$(?:query|execute)Raw(?:<|`)/g) ?? []);
    expect(seen).toBe(all.length);
    expect(open).toEqual([]);
  });

  it("every API handler goes through a wrapper that checks the session and permissions", () => {
    const routes = files.filter((f) => /^src\/app\/api\/v1\/.*route\.ts$/.test(f));
    expect(routes.length).toBeGreaterThan(80);
    for (const f of routes) {
      const handlers = read(f).match(
        /^export (?:const|async function|function) (?:GET|POST|PUT|PATCH|DELETE)\b.*/gm,
      );
      expect([f, handlers?.length ?? 0]).not.toEqual([f, 0]);
      for (const h of handlers!)
        expect([f, h]).toEqual([f, expect.stringMatching(/= require(Permission|SuperAdmin)\b/)]);
    }
  });
});
