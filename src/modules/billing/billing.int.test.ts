/**
 * Subscriptions against the real database and Redis (stub gateway): plan limits on people and
 * roles, features, and paying: the plan changes only after the gateway confirms, once.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { db, unscopedDb } from "@/lib/db";
import { setStubOutcome } from "@/lib/payments";
import { PERMISSIONS } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { syncSystemRoles } from "@/modules/tenants/provision";
import { createUser, updateUser } from "@/modules/users/account-service";
import { setUserRoles } from "@/modules/users/service";
import { updateRole } from "@/modules/roles/service";
import { assertPlanAllows, currentPlan, permissionsInPlan, usage } from "./access";
import { billingOverview, listInvoices, settlePayment, startCheckout } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const DAY = 86_400_000;
const planCode = `TINY-${Date.now()}`;
let tenantId = "",
  planId = "",
  adminId = "",
  mpoRole = "",
  otherTenant = "";
let admin: SessionUser;
let n = 0;
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const codeOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { code?: string; details?: { reason?: string } }) =>
      e.code === "CONFLICT" ? e.details?.reason : e.code,
  );
const add = (roleIds: string[] = [], status: "ACTIVE" | "DISABLED" = "ACTIVE") =>
  inTenant(() =>
    createUser(
      admin,
      {
        name: "Person",
        email: null,
        phone: `+88018${String(Date.now() * 10 + ++n).slice(-8)}`,
        status,
        roleIds,
      },
      meta,
    ),
  );
/** Puts the company on the test plan (or any plan) from now. */
const subscribe = (id: string, periodEnd: Date | null, status: "ACTIVE" | "TRIALING" = "ACTIVE") =>
  inTenant(async () => {
    await db.subscription.deleteMany({});
    await db.subscription.create({
      data: { planId: id, status, startDate: new Date(), periodEnd },
    });
  });

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({ data: { name: "Billing", slug: `billing-${Date.now()}` } })
  ).id;
  otherTenant = (
    await unscopedDb.tenant.create({ data: { name: "Other", slug: `billing-o-${Date.now()}` } })
  ).id;
  planId = (
    await unscopedDb.plan.create({
      data: {
        code: planCode,
        name: "Tiny",
        priceMonthly: "500",
        maxUsers: 4,
        maxMpos: 2,
        features: ["exports"],
      },
    })
  ).id;
  const roles = await unscopedDb.$transaction((tx) => syncSystemRoles(tx, tenantId));
  mpoRole = roles.MPO;
  adminId = (
    await unscopedDb.user.create({
      data: { tenantId, name: "Admin", email: `bill-${Date.now()}@example.com` },
    })
  ).id;
  admin = { id: adminId, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
});

beforeEach(() => subscribe(planId, null));

afterAll(async () => {
  for (const id of [tenantId, otherTenant]) {
    const w = { where: { tenantId: id } };
    await unscopedDb.billingPayment.deleteMany(w);
    await unscopedDb.invoice.deleteMany(w);
    await unscopedDb.subscription.deleteMany(w);
    await unscopedDb.auditLog.deleteMany(w);
    await unscopedDb.userRole.deleteMany(w);
    await unscopedDb.user.deleteMany(w);
    await unscopedDb.rolePermission.deleteMany(w);
    await unscopedDb.role.deleteMany(w);
    await unscopedDb.tenant.delete({ where: { id } });
  }
  await unscopedDb.plan.delete({ where: { id: planId } });
});

describe("plan limits", () => {
  it("stops at the user and MPO limits, whichever way people are added", async () => {
    const a = (await add([mpoRole])).user;
    const b = (await add([mpoRole])).user;
    expect(await inTenant(() => usage())).toEqual({ users: 3, mpos: 2 });
    // A third MPO is refused and leaves nothing behind.
    expect(await codeOf(add([mpoRole]))).toBe("PLAN_MPOS");
    expect(await inTenant(() => usage())).toEqual({ users: 3, mpos: 2 });
    // Neither by giving the role later…
    const c = (await add()).user;
    expect(await codeOf(inTenant(() => setUserRoles(admin, c.id, [mpoRole], meta)))).toBe(
      "PLAN_MPOS",
    );
    // …nor by letting a custom role record visits.
    const role = await inTenant(() =>
      db.role.create({ data: { name: "Helper" }, select: { id: true } }),
    );
    await inTenant(() => setUserRoles(admin, c.id, [role.id], meta));
    expect(
      await codeOf(
        inTenant(() =>
          updateRole(admin, role.id, { name: "Helper", permissions: ["dcr:create"] }, meta),
        ),
      ),
    ).toBe("PLAN_MPOS");

    // 4 of 4 users: a disabled one fits, enabling them does not.
    expect(await codeOf(add())).toBe("PLAN_USERS");
    const off = (await add([], "DISABLED")).user;
    const enable = (id: string, status: "ACTIVE" | "DISABLED") =>
      inTenant(() =>
        updateUser(admin, id, { name: "Person", email: null, phone: off.phone, status }, meta),
      );
    expect(await codeOf(enable(off.id, "ACTIVE"))).toBe("PLAN_USERS");
    // Freeing a seat makes room.
    await inTenant(() =>
      updateUser(
        admin,
        c.id,
        { name: "Person", email: null, phone: c.phone, status: "DISABLED" },
        meta,
      ),
    );
    expect(await codeOf(enable(off.id, "ACTIVE"))).toBe("ok");
    expect([a.id, b.id]).toHaveLength(2);
  });

  it("does not give the last seat to two people at once", async () => {
    await inTenant(() =>
      db.user.updateMany({ where: { NOT: { id: adminId } }, data: { status: "DISABLED" } }),
    );
    await add();
    await add();
    const codes = await Promise.all([codeOf(add()), codeOf(add())]);
    expect(codes.sort()).toEqual(["PLAN_USERS", "ok"]);
  });

  it("switches features with the plan, and falls back to Free when it ends", async () => {
    expect(await codeOf(inTenant(() => assertPlanAllows(["report:export"])))).toBe("ok");
    expect(await codeOf(inTenant(() => assertPlanAllows(["incentive:read"])))).toBe("PLAN_FEATURE");
    expect(await codeOf(inTenant(() => assertPlanAllows(["dcr:read"])))).toBe("ok");
    expect(
      await permissionsInPlan(tenantId, ["dcr:read", "incentive:read", "report:export"]),
    ).toEqual(["dcr:read", "report:export"]);

    await subscribe(planId, new Date(Date.now() - DAY));
    expect((await inTenant(() => currentPlan())).state).toBe("PAST_DUE");
    expect(await codeOf(inTenant(() => assertPlanAllows(["report:export"])))).toBe("ok");
    await subscribe(planId, new Date(Date.now() - DAY), "TRIALING");
    const ended = await inTenant(() => currentPlan());
    expect(ended).toMatchObject({ state: "EXPIRED", rules: { code: "FREE" } });
    expect(await codeOf(inTenant(() => assertPlanAllows(["report:export"])))).toBe("PLAN_FEATURE");
  });
});

describe("paying", () => {
  const checkout = () =>
    inTenant(() => startCheckout(admin, { planCode, provider: "BKASH" }, meta));
  const settle = (reference: string) => inTenant(() => settlePayment(admin, reference, meta));

  it("changes the plan only once the gateway confirms, and renews from the paid date", async () => {
    await inTenant(() => db.subscription.deleteMany({}));
    const { reference, redirectUrl } = await checkout();
    expect(redirectUrl).toContain(reference);
    expect((await settle(reference)).status).toBe("PENDING");
    expect((await inTenant(() => billingOverview())).state).toBe("FREE");

    await setStubOutcome(reference, true);
    expect(await settle(reference)).toMatchObject({ status: "SUCCEEDED", planName: "Tiny" });
    const first = await inTenant(() => billingOverview());
    expect(first).toMatchObject({ state: "ACTIVE", active: { code: planCode } });
    // Asking again gives nothing extra.
    await settle(reference);
    expect((await inTenant(() => billingOverview())).subscribed).toEqual(first.subscribed);

    const second = await checkout();
    await setStubOutcome(second.reference, true);
    // Settled rather than all: only the end state matters here.
    await Promise.allSettled([settle(second.reference), settle(second.reference)]);
    expect((await settle(second.reference)).status).toBe("SUCCEEDED");
    const after = await inTenant(() => billingOverview());
    const months =
      (Date.parse(after.subscribed!.periodEnd!) - Date.parse(first.subscribed!.periodEnd!)) / DAY;
    expect(months).toBeGreaterThanOrEqual(28);
    expect(months).toBeLessThanOrEqual(31);
    expect(await codeOf(checkout())).toBe("already_paid");
    const { items, total } = await inTenant(() => listInvoices({ page: 1, pageSize: 10 } as never));
    expect(total).toBe(2);
    expect(items[0]).toMatchObject({ status: "PAID", amount: "500.00", provider: "BKASH" });
  });

  it("keeps the plan when a payment fails and flags one paid twice", async () => {
    await inTenant(() => db.subscription.deleteMany({}));
    const failed = await checkout();
    await setStubOutcome(failed.reference, false);
    expect((await settle(failed.reference)).status).toBe("FAILED");
    expect((await inTenant(() => billingOverview())).state).toBe("FREE");

    // Two attempts on the same invoice, both paid.
    const [x, y] = [await checkout(), await checkout()];
    await setStubOutcome(x.reference, true);
    await setStubOutcome(y.reference, true);
    expect((await settle(x.reference)).status).toBe("SUCCEEDED");
    expect((await settle(y.reference)).status).toBe("REFUND_DUE");
  });

  it("refuses a plan that is too small, and another company's payment", async () => {
    await inTenant(() => db.subscription.deleteMany({}));
    const { reference } = await checkout();
    await expect(
      runWithTenant(otherTenant, () => settlePayment(admin, reference, meta)),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await unscopedDb.plan.update({ where: { id: planId }, data: { maxUsers: 1 } });
    expect(await codeOf(checkout())).toBe("over_limit");
  });
});
