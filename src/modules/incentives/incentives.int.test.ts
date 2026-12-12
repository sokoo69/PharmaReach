/**
 * Achievement, incentive and leaderboard against the real database (npm run test:int): an MPO is
 * credited with their territory's month (PRIMARY invoices, SECONDARY delivered orders), the rule
 * pays the rate above the threshold, results are stored with a breakdown and recalculated, the
 * leaderboard ranks MPOs and areas, and an MPO sees only their own data.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { accountsOverview } from "@/modules/accounts/service";
import { assign } from "@/modules/assignments/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { targetCreateSchema } from "@/modules/targets/schema";
import { createTarget } from "@/modules/targets/service";
import { createUser } from "@/modules/users/account-service";
import {
  createDispute,
  freezeMonth,
  getPeriod,
  listDisputes,
  markPaid,
  reopenMonth,
  resolveDispute,
} from "./periods";
import { decideProposal, getPolicy, proposeRule } from "./policy";
import { proposalSchema } from "./schema";
import { achievementMonth, calculateIncentives, leaderboard, mpoDetail } from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
// Last month: its reference day (last day) is fixed, so assignments are stable.
const month = addDays(`${dhakaDate(new Date()).slice(0, 7)}-01`, -1).slice(0, 7);
const year = Number(month.slice(0, 4));
const day = `${month}-10`;
let tenantId = "";
let admin: SessionUser, nsm: SessionUser, hr: SessionUser, am: SessionUser;
let m1: SessionUser, m2: SessionUser;
let t1 = "",
  t2 = "",
  productId = "",
  distributorId = "",
  depotId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Incentive test", slug: `incentive-${Date.now()}` },
    })
  ).id;
  const someone = await unscopedDb.user.findFirstOrThrow({ select: { id: true } });
  admin = { id: someone.id, tenantId, permissions: [...PERMISSIONS] } as unknown as SessionUser;
  await inTenant(async () => {
    const node = (type: string, code: string, parentId?: string) =>
      createOrgNode(
        admin,
        orgNodeCreateSchema.parse({ type, code, name: `Unit ${code}`, parentId }),
        meta,
      );
    const z = await node("ZONE", "Z");
    const r = await node("REGION", "R", z.id);
    const a1 = (await node("AREA", "A1", r.id)).id;
    const a2 = (await node("AREA", "A2", r.id)).id;
    t1 = (await node("TERRITORY", "T1", a1)).id;
    t2 = (await node("TERRITORY", "T2", a2)).id;
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88016${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const start = `${year - 1}-01-01`;
    const ids = {
      m1: await person("Alam MPO"),
      m2: await person("Babu MPO"),
      am: await person("Area Manager"),
      nsm: await person("NSM"),
      hr: await person("Accounts"),
    };
    await assign(admin, ids.m1, { kind: "TERRITORY", nodeId: t1, startDate: start }, meta);
    await assign(admin, ids.m2, { kind: "TERRITORY", nodeId: t2, startDate: start }, meta);
    await assign(admin, ids.am, { kind: "MANAGER", nodeId: a1, startDate: start }, meta);
    m1 = asRole(ids.m1, "MPO");
    m2 = asRole(ids.m2, "MPO");
    am = asRole(ids.am, "AREA_MANAGER");
    nsm = asRole(ids.nsm, "NATIONAL_SALES_MANAGER");
    hr = asRole(ids.hr, "ACCOUNTS_HR");
    productId = (
      await db.product.create({
        data: { code: "P1", name: "Prod One", price: "10" },
        select: { id: true },
      })
    ).id;
    depotId = (await db.depot.create({ data: { code: "DP", name: "Depot" }, select: { id: true } }))
      .id;
    distributorId = (
      await db.distributor.create({
        data: { code: "D1", name: "Dist", depotId },
        select: { id: true },
      })
    ).id;
    // Targets: 12000/year all products = 1000 per month, primary and secondary, both territories.
    for (const territoryId of [t1, t2])
      for (const type of ["PRIMARY", "SECONDARY"] as const)
        await createTarget(
          nsm,
          targetCreateSchema.parse({ type, year, territoryId, annualValue: "12000" }),
          meta,
        );
    // Primary: T1 sold 1100 (110%), T2 sold 800 (80%).
    const sale = (territoryId: string, invoiceNo: string, value: string) =>
      db.salesImport.create({
        data: {
          invoiceNo,
          invoiceDate: new Date(`${day}T00:00:00Z`),
          distributorId,
          territoryId,
          productId,
          qty: 10,
          value,
          createdById: ids.nsm,
        },
      });
    await sale(t1, "I-1", "1100");
    await sale(t2, "I-2", "800");
    // Secondary: one delivered order of 500 in T1.
    const pharmacy = await db.pharmacy.create({
      data: { territoryId: t1, name: "Ph", lat: 23.7, lng: 90.4 },
      select: { id: true },
    });
    await db.order.create({
      data: {
        orderNo: "O-1",
        clientUuid: "c-1",
        pharmacyId: pharmacy.id,
        mpoId: ids.m1,
        depotId,
        territoryId: t1,
        status: "DELIVERED",
        total: "500",
        creditLimit: "0",
        dueAmount: "0",
        orderedAt: new Date(`${day}T06:00:00Z`),
      },
    });
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "expense",
    "incentiveDispute",
    "incentiveRun",
    "incentivePeriod",
    "incentiveResult",
    "incentiveRuleProposal",
    "incentiveRule",
    "orderItem",
    "order",
    "pharmacy",
    "salesImport",
    "targetMonth",
    "target",
    "distributor",
    "depot",
    "product",
    "auditLog",
    "territoryAssignment",
    "managerAssignment",
    "user",
  ] as const) {
    await (unscopedDb[m] as unknown as { deleteMany: (a: unknown) => Promise<unknown> }).deleteMany(
      { where: w },
    );
  }
  for (const type of ["TERRITORY", "AREA", "REGION", "ZONE"] as const)
    await unscopedDb.orgNode.deleteMany({ where: { ...w, type } });
  await unscopedDb.tenant.delete({ where: { id: tenantId } });
});

describe("achievement and incentive", () => {
  it("credits each MPO with their territory's month", async () => {
    const a = await inTenant(() => achievementMonth(nsm, month));
    expect(a.rule).toBeNull();
    expect(a.rows.map((r) => [r.mpo.name, r.primary.pct, r.secondary.pct])).toEqual([
      ["Alam MPO", 110, 50],
      ["Babu MPO", 80, 0],
    ]);
    expect(a.rows[0]).toMatchObject({ area: { code: "A1" }, estimate: null, calculated: null });
    // The area manager sees only area A1's MPO; an MPO only themselves.
    expect((await inTenant(() => achievementMonth(am, month))).rows.map((r) => r.mpo.id)).toEqual([
      m1.id,
    ]);
    expect((await inTenant(() => achievementMonth(m2, month))).rows.map((r) => r.mpo.id)).toEqual([
      m2.id,
    ]);
  });

  it("applies a policy only once the National Sales Manager approves it", async () => {
    const propose = (who: SessionUser, thresholdPct: string) =>
      inTenant(() =>
        proposeRule(
          who,
          proposalSchema.parse({ basis: "PRIMARY", thresholdPct, ratePct: "10" }),
          meta,
        ),
      );
    const p = await propose(hr, "90");
    expect(await reasonOf(propose(hr, "80"))).toBe("pending_exists");
    // Not in force yet: no calculation possible.
    expect(await reasonOf(inTenant(() => calculateIncentives(nsm, month, null, meta)))).toBe(
      "no_rule",
    );
    const own = await propose(nsm, "1").catch(() => null);
    expect(own).toBeNull(); // still one pending
    expect(
      await reasonOf(
        inTenant(() => decideProposal(hr, p.id, { decision: "APPROVE", note: null }, meta)),
      ),
    ).toBe("own_proposal");
    const policy = await inTenant(() =>
      decideProposal(nsm, p.id, { decision: "APPROVE", note: "ok" }, meta),
    );
    expect(policy.active).toMatchObject({
      thresholdPct: "90.00",
      approvedBy: "NSM",
      updatedBy: "Accounts",
    });
    expect(policy.pending).toBeNull();
    expect((await inTenant(() => getPolicy())).history[0]).toMatchObject({ status: "APPROVED" });
  });

  it("calculates, needs a reason to recalculate, and keeps the trail", async () => {
    // Alam: threshold 900, above 200, 10% = 20. Babu: below 90%.
    expect(await inTenant(() => calculateIncentives(nsm, month, null, meta))).toEqual({
      count: 2,
      changed: 2,
      total: "20.00",
    });
    const mine = await inTenant(() => mpoDetail(m1, month));
    expect(mine).toMatchObject({ periodStatus: "OPEN", dispute: null });
    expect(mine.result).toMatchObject({ amount: "20.00", achievementPct: 110 });
    expect(mine.result!.breakdown.incentive).toMatchObject({
      eligible: true,
      thresholdAmount: "900.00",
      aboveThreshold: "200.00",
    });
    expect(mine.result!.breakdown.primary.products).toEqual([
      expect.objectContaining({ achieved: "1100.00", achievedQty: 10, targetQty: null }),
    ]);
    expect(await reasonOf(inTenant(() => mpoDetail(m1, month, m2.id)))).toBe("NOT_FOUND");

    expect(await reasonOf(inTenant(() => calculateIncentives(nsm, month, null, meta)))).toBe(
      "reason_required",
    );
    // New approved policy (75%), then recalculation with a reason.
    const p = await inTenant(() =>
      proposeRule(
        hr,
        proposalSchema.parse({ basis: "PRIMARY", thresholdPct: "75", ratePct: "10" }),
        meta,
      ),
    );
    await inTenant(() => decideProposal(nsm, p.id, { decision: "APPROVE", note: null }, meta));
    expect(
      await inTenant(() => calculateIncentives(nsm, month, "Threshold lowered to 75%", meta)),
    ).toEqual({ count: 2, changed: 2, total: "40.00" }); // 35 + 5
    const period = await inTenant(() => getPeriod(month));
    expect(period.runs.map((r) => [r.thresholdPct, r.total, r.changed, r.reason])).toEqual([
      ["75.00", "40.00", 2, "Threshold lowered to 75%"],
      ["90.00", "20.00", 2, null],
    ]);
    // Same figures again: nothing changed.
    expect(await inTenant(() => calculateIncentives(nsm, month, "Check", meta))).toMatchObject({
      changed: 0,
    });
    expect(await inTenant(() => db.auditLog.count({ where: { action: "incentive.result" } }))).toBe(
      4,
    );
    const live = await inTenant(() => achievementMonth(nsm, month));
    expect(live.rows.map((r) => [r.estimate, r.calculated?.amount])).toEqual([
      ["35.00", "35.00"],
      ["5.00", "5.00"],
    ]);
  });

  it("disputes block freezing; a frozen month takes no edits until reopened", async () => {
    expect(await reasonOf(inTenant(() => createDispute(m2, month, "Order missing", meta)))).toBe(
      "ok",
    );
    expect(await reasonOf(inTenant(() => createDispute(m2, month, "Again please", meta)))).toBe(
      "already_open",
    );
    expect(await reasonOf(inTenant(() => freezeMonth(nsm, month, meta)))).toBe("open_disputes");
    const [d] = await inTenant(() => listDisputes(am, month)); // A1 only: not Babu's
    expect(d).toBeUndefined();
    const [open] = await inTenant(() => listDisputes(nsm, month, "OPEN"));
    expect(open).toMatchObject({ mpo: { id: m2.id }, amount: "5.00" });
    expect(
      await reasonOf(
        inTenant(() => resolveDispute(am, open.id, { decision: "REJECT", note: "no" }, meta)),
      ),
    ).toBe("NOT_FOUND");
    await inTenant(() =>
      resolveDispute(nsm, open.id, { decision: "REJECT", note: "Order was not delivered" }, meta),
    );
    expect((await inTenant(() => mpoDetail(m2, month))).dispute).toMatchObject({
      status: "REJECTED",
      resolutionNote: "Order was not delivered",
    });

    const frozen = await inTenant(() => freezeMonth(hr, month, meta));
    expect(frozen).toMatchObject({ status: "FROZEN", frozenBy: "Accounts" });
    expect(await reasonOf(inTenant(() => calculateIncentives(nsm, month, "x again", meta)))).toBe(
      "period_frozen",
    );
    expect(await reasonOf(inTenant(() => createDispute(m1, month, "Too low!", meta)))).toBe(
      "period_frozen",
    );
    expect(await reasonOf(inTenant(() => freezeMonth(hr, month, meta)))).toBe("already_frozen");
    const reopened = await inTenant(() => reopenMonth(nsm, month, "Late invoice found", meta));
    expect(reopened).toMatchObject({ status: "OPEN", reopenReason: "Late invoice found" });
    expect(
      await reasonOf(inTenant(() => calculateIncentives(nsm, month, "Late invoice", meta))),
    ).toBe("ok");
    // The current month cannot be frozen.
    expect(
      await reasonOf(inTenant(() => freezeMonth(hr, dhakaDate(new Date()).slice(0, 7), meta))),
    ).toBe("month_not_over");
  });

  it("ranks MPOs and areas", async () => {
    const mpos = await inTenant(() => leaderboard(nsm, month, "PRIMARY", "MPO"));
    expect(mpos.map((r) => [r.rank, r.name, r.pct])).toEqual([
      [1, "Alam MPO", 110],
      [2, "Babu MPO", 80],
    ]);
    const areas = await inTenant(() => leaderboard(nsm, month, "SECONDARY", "AREA"));
    expect(areas.map((r) => [r.rank, r.code, r.target, r.achieved, r.pct, r.people])).toEqual([
      [1, "A1", "1000.00", "500.00", 50, 1],
      [2, "A2", "1000.00", "0.00", 0, 1],
    ]);
  });

  it("Accounts pays a frozen month once; a paid month stays closed", async () => {
    const pay = (paidOn: string, reference = "BANK-77") =>
      inTenant(() => markPaid(hr, { month, paidOn, reference }, meta));
    const today = dhakaDate(new Date());
    expect(await reasonOf(pay(today))).toBe("not_frozen");
    await inTenant(() => freezeMonth(hr, month, meta));
    expect(await reasonOf(pay(addDays(today, 1)))).toBe("future_day");
    expect(await pay(today)).toMatchObject({
      status: "FROZEN",
      paid: { on: today, reference: "BANK-77", by: "Accounts" },
    });
    expect(await reasonOf(pay(today))).toBe("already_paid");
    expect(await reasonOf(inTenant(() => reopenMonth(nsm, month, "Too late now", meta)))).toBe(
      "already_paid",
    );
    expect((await inTenant(() => mpoDetail(m1, month))).paidOn).toBe(today);
    const told = await inTenant(() =>
      db.notification.findMany({ where: { type: "incentive.paid" }, select: { userId: true } }),
    );
    expect(told.map((n) => n.userId).sort()).toEqual([m1.id, m2.id].sort());
  });

  it("the Accounts dashboard shows payouts and every unpaid claim, whatever its month", async () => {
    const claim = (mpoId: string, d: string, status: "SUBMITTED" | "APPROVED" | "REIMBURSED") =>
      db.expense.create({
        data: {
          mpoId,
          day: new Date(`${d}T00:00:00Z`),
          visits: 1,
          km: "1",
          outstation: false,
          daAmount: "100",
          taAmount: "0.50",
          total: "100.50",
          rates: {},
          route: [],
          status,
          ...(status === "REIMBURSED" && {
            reimbursedById: hr.id,
            reimbursedAt: new Date(),
            reimbursedOn: new Date(`${day}T00:00:00Z`),
            reimbursementRef: "R-1",
          }),
        },
      });
    await inTenant(async () => {
      await claim(m1.id, `${year - 1}-01-05`, "APPROVED");
      await claim(m1.id, day, "SUBMITTED");
      await claim(m2.id, day, "SUBMITTED");
      await claim(m2.id, `${month}-11`, "REIMBURSED");
    });
    const o = await inTenant(() => accountsOverview(hr, month));
    expect(o.expenses).toMatchObject({
      payable: { count: 1, total: "100.50" },
      waiting: { count: 2, total: "201.00" },
      reimbursed: { count: 1, total: "100.50" },
    });
    expect(o.expenses.rows.map((r) => [r.mpo.id, r.oldestDay])).toEqual([
      [m1.id, `${year - 1}-01-05`],
      [m2.id, day],
    ]);
    expect(o.payouts).toHaveLength(6);
    expect(o.payouts[0]).toMatchObject({
      month,
      status: "FROZEN",
      people: 2,
      total: "40.00",
      paid: { reference: "BANK-77" },
    });
    // Nobody checked in: both MPOs were absent on every working day of last month.
    expect(o.attendance.month).toMatchObject({ present: 0, late: 0, onLeave: 0 });
    expect(o.attendance.ratePct).toBe(0);
    expect(o.attendance.absentees).toHaveLength(2);
  });
});
