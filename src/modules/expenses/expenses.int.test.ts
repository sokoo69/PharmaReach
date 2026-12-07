/**
 * DA/TA claims against the real database (npm run test:int): the route is rebuilt from the day's
 * valid check-ins and priced with the company rates; only someone in scope decides; an approved
 * day cannot be resubmitted. The calculation itself is unit-tested in rules.test.ts.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate } from "@/lib/dates";
import { unscopedDb } from "@/lib/db";
import { PERMISSIONS, SYSTEM_ROLES } from "@/lib/permissions";
import { runWithTenant } from "@/lib/tenant-context";
import { assign } from "@/modules/assignments/service";
import { checkInSchema } from "@/modules/dcr/schema";
import { checkIn, checkOut } from "@/modules/dcr/service";
import { doctorInputSchema } from "@/modules/doctors/schema";
import { createDoctor } from "@/modules/doctors/service";
import { orgNodeCreateSchema } from "@/modules/org/schema";
import { createOrgNode } from "@/modules/org/service";
import { createUser } from "@/modules/users/account-service";
import { expenseDecisionSchema, expenseListQuerySchema, expenseSubmitSchema } from "./schema";
import {
  decideExpense,
  expenseSummary,
  listExpenses,
  previewExpense,
  reimburseExpenses,
  submitExpense,
} from "./service";

const meta = { ip: "127.0.0.1", userAgent: "vitest" };
const CHAMBER = { lat: 23.7383, lng: 90.3958 };
/** ~1.0 km north of CHAMBER (0.009° of latitude). */
const FAR = { lat: 23.7473, lng: 90.3958 };
const today = dhakaDate(new Date());
let tenantId = "";
let admin: SessionUser, mpo: SessionUser, other: SessionUser, am: SessionUser, hr: SessionUser;
let doctorId = "",
  farDoctorId = "";
const inTenant = <T>(fn: () => Promise<T>) => runWithTenant(tenantId, fn);
const reasonOf = (p: Promise<unknown>) =>
  p.then(
    () => "ok",
    (e: { details?: { reason?: string }; code?: string }) => e.details?.reason ?? e.code,
  );
const asRole = (id: string, role: keyof typeof SYSTEM_ROLES) =>
  ({ id, tenantId, permissions: [...SYSTEM_ROLES[role].permissions] }) as unknown as SessionUser;
/** Dhaka hh:mm on `day` as an instant (UTC+6). */
const at = (day: string, hhmm: string) => new Date(`${day}T${hhmm}:00+06:00`);
/** A full visit at a doctor, checking in at `pos` (default: the doctor's chamber). */
const visit = async (who: SessionUser, when: Date, doctor: string, pos = CHAMBER) =>
  inTenant(async () => {
    const v = await checkIn(
      who,
      checkInSchema.parse({ clientUuid: randomUUID(), doctorId: doctor, ...pos, accuracyM: 10 }),
      meta,
      when,
    );
    await checkOut(who, v.id, { ...pos, accuracyM: 10 }, meta, new Date(when.getTime() + 60_000));
    return v;
  });

beforeAll(async () => {
  tenantId = (
    await unscopedDb.tenant.create({
      data: { name: "Expense test", slug: `expense-${Date.now()}` },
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
    const t1 = (await node("TERRITORY", "T1", a1)).id;
    const t2 = (await node("TERRITORY", "T2", a2)).id;
    let n = 0;
    const person = async (name: string) =>
      (
        await createUser(
          admin,
          {
            name,
            email: null,
            phone: `+88014${String(Date.now() * 10 + ++n).slice(-8)}`,
            status: "ACTIVE",
            roleIds: [],
          },
          meta,
        )
      ).user.id;
    const ids = {
      mpo: await person("Rahim MPO"),
      other: await person("Karim MPO"),
      am: await person("Area Manager"),
      hr: await person("HR"),
    };
    const start = addDays(today, -40);
    await assign(admin, ids.mpo, { kind: "TERRITORY", nodeId: t1, startDate: start }, meta);
    await assign(admin, ids.other, { kind: "TERRITORY", nodeId: t2, startDate: start }, meta);
    await assign(admin, ids.am, { kind: "MANAGER", nodeId: a1, startDate: start }, meta);
    mpo = asRole(ids.mpo, "MPO");
    other = asRole(ids.other, "MPO");
    am = asRole(ids.am, "AREA_MANAGER");
    hr = asRole(ids.hr, "ACCOUNTS_HR");
    const doctor = async (name: string, territoryId: string, place = CHAMBER) =>
      (
        await createDoctor(
          admin,
          doctorInputSchema.parse({
            name,
            specialty: "Medicine",
            degree: "MBBS",
            doctorClass: "A",
            territoryId,
            chambers: [{ name: "Chamber", ...place }],
          }),
          meta,
        )
      ).id;
    doctorId = await doctor("Dr Alpha", t1);
    farDoctorId = await doctor("Dr Gamma", t1, FAR);
  });
});

afterAll(async () => {
  if (!tenantId) return;
  const w = { tenantId };
  for (const m of [
    "expense",
    "attendance",
    "dcr",
    "auditLog",
    "doctor",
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

const yesterday = addDays(today, -1);
const submit = (who: SessionUser, day: string, note?: string) =>
  inTenant(() => submitExpense(who, expenseSubmitSchema.parse({ day, note }), meta));

describe("expenses", () => {
  it("prices the route of valid check-ins with the company rates", async () => {
    await visit(mpo, at(yesterday, "09:30"), doctorId);
    await visit(mpo, at(yesterday, "11:00"), farDoctorId, FAR);
    // Checked in 5 km away from Dr Alpha: invalid, so not on the route.
    await visit(mpo, at(yesterday, "13:00"), doctorId, { lat: 23.7833, lng: 90.3958 });
    await visit(mpo, at(yesterday, "15:00"), doctorId);
    const p = await inTenant(() => previewExpense(mpo, yesterday));
    expect(p.invalidVisits).toBe(1);
    expect(p.stops.map((s) => s.legKm)).toEqual([null, "1.0", "1.0"]);
    // Defaults: DA 300 (headquarter), TA 4/km.
    expect(p.calc).toMatchObject({ visits: 3, km: "2.0", da: "300.00", ta: "8.00" });
    expect(p.calc.total).toBe("308.00");
    expect(p.existing).toBeNull();
  });

  it("submits, refuses bad days, and only someone in scope decides", async () => {
    const e = await submit(mpo, yesterday, "Bus fare");
    expect(e).toMatchObject({ status: "SUBMITTED", km: "2.0", total: "308.00", visits: 3 });
    expect(e.stops).toHaveLength(3);
    expect(await reasonOf(submit(mpo, addDays(today, 1)))).toBe("future_day");
    expect(await reasonOf(submit(mpo, addDays(today, -8)))).toBe("too_old");
    expect(await reasonOf(submit(mpo, addDays(today, -3)))).toBe("no_visits");
    // Resubmitting a pending claim recalculates it in place.
    expect((await submit(mpo, yesterday)).id).toBe(e.id);

    const q = expenseListQuerySchema.parse({});
    expect((await inTenant(() => listExpenses(am, q, true))).items.map((x) => x.id)).toEqual([
      e.id,
    ]);
    expect((await inTenant(() => listExpenses(other, q, false))).items).toEqual([]);
    const decide = (who: SessionUser, decision: "APPROVE" | "REJECT") =>
      inTenant(() => decideExpense(who, e.id, { decision, note: null }, meta));
    expect(await reasonOf(decide(mpo, "APPROVE"))).toBe("own_request");
    expect(await reasonOf(decide(other, "APPROVE"))).toBe("NOT_FOUND"); // T2 is not T1
    const ok = await decide(am, "APPROVE");
    expect(ok.status).toBe("APPROVED");
    expect(await reasonOf(decide(hr, "REJECT"))).toBe("wrong_status");
    expect(await reasonOf(submit(mpo, yesterday))).toBe("already_approved");
    const { totalAmount } = await inTenant(() => listExpenses(hr, q, true));
    expect(totalAmount).toBe("308.00");
  });

  it("rejection needs a comment; a rejected day can be sent again", async () => {
    const day = addDays(today, -2);
    await visit(mpo, at(day, "10:00"), doctorId);
    const e = await submit(mpo, day);
    expect(expenseDecisionSchema.safeParse({ decision: "REJECT", note: " " }).success).toBe(false);
    const rejected = await inTenant(() =>
      decideExpense(
        am,
        e.id,
        expenseDecisionSchema.parse({ decision: "REJECT", note: "Duplicate day" }),
        meta,
      ),
    );
    expect(rejected).toMatchObject({ status: "REJECTED", decisionNote: "Duplicate day" });
    const again = await submit(mpo, day);
    expect(again).toMatchObject({ id: e.id, status: "SUBMITTED", decisionNote: null });
  });

  it("Accounts reimburses an MPO's approved month; the summary follows", async () => {
    const month = yesterday.slice(0, 7);
    const pay = (who: SessionUser, paidOn = today) =>
      inTenant(() =>
        reimburseExpenses(who, { mpoId: mpo.id, month, paidOn, reference: "BK-123" }, meta),
      );
    expect(await reasonOf(pay(hr, addDays(today, 1)))).toBe("future_day");
    expect(await reasonOf(pay(other))).toBe("NOT_FOUND"); // not in an MPO's scope

    const before = await inTenant(() => expenseSummary(hr, month, true));
    const row = before.rows.find((r) => r.mpo.id === mpo.id)!;
    expect(row).toMatchObject({ territory: "T1", payable: "308.00", reimbursed: "0.00" });

    // Only the approved claim (yesterday) is paid; a pending one (if in this month) stays.
    expect(await pay(hr)).toEqual({ count: 1, total: "308.00" });
    expect(await reasonOf(pay(hr))).toBe("nothing_to_reimburse");
    const after = await inTenant(() => expenseSummary(hr, month, true));
    expect(after.rows.find((r) => r.mpo.id === mpo.id)).toMatchObject({
      payable: "0.00",
      reimbursed: "308.00",
    });
    expect(after.totals.reimbursed).toBe("308.00");
    const claims = await inTenant(() =>
      listExpenses(mpo, expenseListQuerySchema.parse({ status: "REIMBURSED" }), false),
    );
    expect(claims.items[0]).toMatchObject({ reimbursementRef: "BK-123", reimbursedOn: today });
    expect(await reasonOf(submit(mpo, yesterday))).toBe("already_approved");
    // An MPO's own summary: only their row.
    const own = await inTenant(() => expenseSummary(other, month, false));
    expect(own.rows).toEqual([]);
  });
});
