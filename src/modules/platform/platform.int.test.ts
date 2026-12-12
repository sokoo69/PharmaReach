/**
 * Super admin panel against the real database and Redis: plan rules, setting a company's plan,
 * revenue, refunds, read-only company views and system health.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { unscopedDb } from "@/lib/db";
import { recordError } from "@/lib/error-log";
import { dhakaDate, addDays } from "@/lib/dates";
import {
  activeImpersonation,
  endImpersonation,
  startImpersonation,
} from "@/modules/impersonation/service";
import { systemHealth } from "./health";
import {
  createPlan,
  listPlans,
  markRefunded,
  revenueSummary,
  setTenantPlan,
  tenantUsage,
  updatePlan,
} from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const stamp = Date.now();
const code = `GOLD_${stamp}`;
const input = {
  name: "Gold",
  priceMonthly: "900.50",
  maxUsers: 10,
  maxMpos: null,
  features: ["exports" as const],
  isActive: true,
};
let tenantId = "",
  adminId = "",
  memberId = "",
  planId = "";
const admin = () => ({ id: adminId, tenantId: null });
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { code?: string; details?: { reason?: string } }) => e.details?.reason ?? e.code,
  );
const logged = (action: string) => unscopedDb.auditLog.count({ where: { tenantId, action } });

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({ data: { name: "Platform", slug: `platform-${stamp}` } })
  ).id;
  adminId = (
    await unscopedDb.user.create({
      data: { name: "Root", email: `root-${stamp}@example.com`, isSuperAdmin: true },
    })
  ).id;
  memberId = (
    await unscopedDb.user.create({
      data: { tenantId, name: "Member", email: `member-${stamp}@example.com` },
    })
  ).id;
});

afterAll(async () => {
  await unscopedDb.auditLog.deleteMany({ where: { OR: [{ tenantId }, { actorId: adminId }] } });
  await unscopedDb.impersonationSession.deleteMany({ where: { tenantId } });
  await unscopedDb.billingPayment.deleteMany({ where: { tenantId } });
  await unscopedDb.invoice.deleteMany({ where: { tenantId } });
  await unscopedDb.subscription.deleteMany({ where: { tenantId } });
  await unscopedDb.user.deleteMany({ where: { id: { in: [adminId, memberId] } } });
  await unscopedDb.tenant.deleteMany({ where: { id: tenantId } });
  await unscopedDb.plan.deleteMany({ where: { code } });
});

describe("plans", () => {
  it("adds and changes a plan, and keeps Free free", async () => {
    const plan = await createPlan(admin(), { code, ...input }, meta);
    planId = plan.id;
    expect(plan).toMatchObject({ code, priceMonthly: "900.50", companies: 0 });
    expect(await reasonOf(createPlan(admin(), { code, ...input }, meta))).toBe("code_taken");
    expect(await reasonOf(updatePlan(admin(), planId, { ...input, priceMonthly: "0" }, meta))).toBe(
      "price_needed",
    );
    const free = (await listPlans()).find((p) => p.code === "FREE")!;
    const { name, maxUsers, maxMpos, features } = free;
    const same = { name, maxUsers, maxMpos, features };
    for (const bad of [
      { priceMonthly: "5", isActive: true },
      { priceMonthly: "0", isActive: false },
    ])
      expect(await reasonOf(updatePlan(admin(), free.id, { ...same, ...bad }, meta))).toBe(
        "free_plan",
      );
    expect((await updatePlan(admin(), planId, { ...input, maxUsers: 12 }, meta)).maxUsers).toBe(12);
  });
});

describe("one company", () => {
  it("sets the plan by hand, closing the old one", async () => {
    expect((await tenantUsage(tenantId)).plan.state).toBe("FREE");
    const today = dhakaDate(new Date());
    const set = (until: string | null) =>
      setTenantPlan(admin(), tenantId, { planId, until, note: "bank transfer" }, meta);
    expect(await reasonOf(set(addDays(today, -1)))).toBe("past_day");
    await set(null);
    const usage = await set(addDays(today, 10));
    expect(usage).toMatchObject({
      plan: { state: "ACTIVE", subscribed: { name: "Gold" }, rules: { maxUsers: 12 } },
      usage: { users: 1, mpos: 0 },
    });
    const rows = await unscopedDb.subscription.findMany({ where: { tenantId } });
    expect(rows.map((r) => r.endDate === null).sort()).toEqual([false, true]);
    expect(await logged("billing.plan_set")).toBe(2);
  });

  it("counts paid invoices in revenue and settles a refund once", async () => {
    const before = await revenueSummary();
    const invoice = await unscopedDb.invoice.create({
      data: {
        tenantId,
        planId,
        planName: "Gold",
        createdById: memberId,
        number: `T-${stamp}`,
        amount: "900.50",
        status: "PAID",
        paidAt: new Date(),
      },
    });
    const payment = await unscopedDb.billingPayment.create({
      data: {
        tenantId,
        invoiceId: invoice.id,
        provider: "BKASH",
        reference: `R-${stamp}`,
        amount: "900.50",
        status: "REFUND_DUE",
      },
    });
    const after = await revenueSummary();
    expect(after.months).toHaveLength(12);
    expect(after.months[0].month).toBe(dhakaDate(new Date()).slice(0, 7));
    expect(Number(after.months[0].total) - Number(before.months[0].total)).toBeCloseTo(900.5);
    expect(after.plans.find((p) => p.name === "Gold")).toMatchObject({
      companies: 1,
      paying: 1,
      recurring: "900.50",
    });
    expect(after.refunds.map((r) => r.id)).toContain(payment.id);
    const refund = () => markRefunded(admin(), payment.id, "sent", meta);
    expect(
      await Promise.all([reasonOf(refund()), reasonOf(refund())]).then((r) => r.sort()),
    ).toEqual(["ok", "wrong_status"]);
    expect(await logged("billing.refunded")).toBe(1);
  });
});

describe("viewing a company", () => {
  const start = (who: string) => startImpersonation(who, { tenantId, reason: "ticket 42" }, meta);

  it("is for super admins, recorded, and only for the one who opened it", async () => {
    expect(await reasonOf(start(memberId))).toBe("FORBIDDEN");
    const id = await start(adminId);
    expect(await logged("support.view_start")).toBe(1);
    expect(await activeImpersonation(id, adminId)).toMatchObject({ tenantId });
    expect(await activeImpersonation(id, memberId)).toBeNull();
    await endImpersonation(id, adminId, meta);
    await endImpersonation(id, adminId, meta);
    expect(await activeImpersonation(id, adminId)).toBeNull();
    expect(await logged("support.view_end")).toBe(1);
    expect((await tenantUsage(tenantId)).supportViews).toMatchObject([
      { admin: "Root", reason: "ticket 42" },
    ]);
  });

  it("ends after its time", async () => {
    const id = await start(adminId);
    await unscopedDb.impersonationSession.update({
      where: { id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect(await activeImpersonation(id, adminId)).toBeNull();
  });
});

it("reports health, queues and errors", async () => {
  const before = await systemHealth();
  expect(before).toMatchObject({ database: { ok: true }, redis: { ok: true } });
  expect(before.queues).toHaveLength(6);
  expect(before.queues.every((q) => q.counts)).toBe(true);
  await recordError("api", "GET /test", new Error("boom"));
  const after = await systemHealth();
  expect(after.errors!.last24h.api).toBe(before.errors!.last24h.api + 1);
  expect(after.errors!.recent[0]).toMatchObject({ source: "api", where: "GET /test" });
});
