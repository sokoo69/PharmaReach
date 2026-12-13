import { randomUUID } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { addDays, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { evaluateFix } from "@/modules/dcr/rules";
import type { DcrFlags } from "@/modules/dcr/schema";
import { DEFAULT_SETTINGS } from "@/modules/settings/schema";
import { at, between, isWorkday, monthOf, pick, recentDays } from "./context";
import type { DemoContext, DemoTerritory } from "./context";

const RULES = {
  radiusM: DEFAULT_SETTINGS.gpsRadiusM,
  maxAccuracyM: DEFAULT_SETTINGS.gpsAccuracyM,
};
const VISITS_PER_DAY = 5;
const MONTHLY_SAMPLES = 60;
/** At most this many units per visit and about every fifth doctor visit: stays under the doctor limit. */
const SAMPLE_UNITS = 2;

type Rows = {
  visits: Prisma.DcrCreateManyInput[];
  products: Prisma.DcrProductCreateManyInput[];
  samples: Prisma.DcrSampleCreateManyInput[];
  ledger: Prisma.SampleLedgerCreateManyInput[];
  attendance: Prisma.AttendanceCreateManyInput[];
};

const jitter = (ctx: DemoContext, p: { lat: number; lng: number }, spread: number) => ({
  lat: Number((p.lat + (ctx.random() - 0.5) * spread).toFixed(6)),
  lng: Number((p.lng + (ctx.random() - 0.5) * spread).toFixed(6)),
});

/** The `n`-th stop of a day: four doctors in rotation, then a pharmacy. */
function stopOf(t: DemoTerritory, dayIndex: number, n: number) {
  if (n === VISITS_PER_DAY - 1) {
    const p = t.pharmacies[dayIndex % t.pharmacies.length];
    return { doctorId: null, pharmacyId: p.id, chamberId: null, place: p };
  }
  const d = t.doctors[(dayIndex * (VISITS_PER_DAY - 1) + n) % t.doctors.length];
  return { doctorId: d.id, pharmacyId: null, chamberId: d.chamber.id, place: d.chamber };
}

function addVisit(
  ctx: DemoContext,
  rows: Rows,
  t: DemoTerritory,
  input: { start: Date; dayIndex: number; n: number; planItemId: string | null; open: boolean },
): void {
  const stop = stopOf(t, input.dayIndex, input.n);
  // About one in fifteen is recorded from too far away: an invalid visit.
  const far = ctx.random() < 0.07;
  const fix = {
    ...jitter(ctx, stop.place, far ? 0.02 : 0.0006),
    accuracyM: between(ctx, 8, 35),
  };
  const result = evaluateFix(fix, stop.place, RULES);
  const out = { ...jitter(ctx, stop.place, 0.0006), accuracyM: between(ctx, 8, 35) };
  const left = evaluateFix(out, stop.place, RULES);
  const signal = { zeroAccuracy: false, repeatedCoordsOf: null };
  const flags: DcrFlags = {
    checkIn: { ...signal, accuracyM: fix.accuracyM, reasons: result.reasons, rules: RULES },
    ...(!input.open && {
      checkOut: {
        ...signal,
        accuracyM: out.accuracyM,
        sameAsCheckIn: false,
        outsideRadius: !left.withinRadius,
      },
    }),
  };
  const id = randomUUID();
  const day = dhakaDate(input.start);
  rows.visits.push({
    id,
    clientUuid: randomUUID(),
    mpoId: t.mpoId,
    doctorId: stop.doctorId,
    pharmacyId: stop.pharmacyId,
    chamberId: stop.chamberId,
    planItemId: input.planItemId,
    checkInAt: input.start,
    checkInLat: fix.lat,
    checkInLng: fix.lng,
    checkInAccuracyM: fix.accuracyM,
    distanceM: result.distanceM,
    valid: result.valid,
    flags,
    ...(!input.open && {
      checkOutAt: new Date(input.start.getTime() + between(ctx, 6, 18) * 60_000),
      checkOutLat: out.lat,
      checkOutLng: out.lng,
      checkOutAccuracyM: out.accuracyM,
      checkOutDistanceM: left.distanceM,
    }),
  });
  if (input.n === 0)
    rows.attendance.push({
      userId: t.mpoId,
      day: dayToDate(day),
      firstCheckInAt: input.start,
      firstDcrId: id,
    });
  if (!stop.doctorId || input.open) return;

  const first = between(ctx, 0, ctx.products.length - 1);
  for (const offset of [0, 3]) {
    rows.products.push({
      dcrId: id,
      productId: ctx.products[(first + offset) % ctx.products.length].id,
      response: pick(ctx, ["POSITIVE", "POSITIVE", "NEUTRAL", "NEGATIVE"] as const),
    });
  }
  if ((input.dayIndex + input.n) % 5 !== 0) return;
  const batchId = ctx.batches[input.n % 3].id;
  rows.samples.push({ dcrId: id, batchId, qty: SAMPLE_UNITS });
  rows.ledger.push({
    mpoId: t.mpoId,
    batchId,
    type: "ISSUE",
    qty: -SAMPLE_UNITS,
    doctorId: stop.doctorId,
    dcrId: id,
    createdById: t.mpoId,
    createdAt: input.start,
  });
}

/** This month's approved plan for one MPO: what was visited, two misses a week, and what is ahead. */
async function seedPlan(ctx: DemoContext, t: DemoTerritory): Promise<Map<string, string>> {
  const month = monthOf(ctx, 0);
  const approverId = await managerIdOf(t);
  const submittedAt = at(addDays(`${month}-01`, -3), 18);
  const plan = await db.tourPlan.create({
    data: {
      ownerId: t.mpoId,
      month,
      status: "APPROVED",
      approverId,
      submittedAt,
      decidedAt: at(addDays(`${month}-01`, -2), 11),
    },
    select: { id: true },
  });
  await db.tourPlanEvent.createMany({
    data: [
      { planId: plan.id, actorId: t.mpoId, type: "SUBMITTED", createdAt: submittedAt },
      {
        planId: plan.id,
        actorId: approverId,
        type: "APPROVED",
        createdAt: at(addDays(`${month}-01`, -2), 11),
      },
    ],
  });
  const items = new Map<string, string>();
  const rows: Prisma.TourPlanItemCreateManyInput[] = [];
  for (let day = `${month}-01`; day.startsWith(month); day = addDays(day, 1)) {
    if (!isWorkday(day)) continue;
    const dayIndex = dayNumber(day);
    for (let n = 0; n < VISITS_PER_DAY; n++) {
      const stop = stopOf(t, dayIndex, n);
      const id = randomUUID();
      items.set(`${day}:${n}`, id);
      rows.push({
        id,
        planId: plan.id,
        date: dayToDate(day),
        doctorId: stop.doctorId,
        pharmacyId: stop.pharmacyId,
        status: day < ctx.today ? "VISITED" : "PLANNED",
      });
    }
    if (day < ctx.today && dayIndex % 3 === 0) {
      const missed = t.doctors[(dayIndex * (VISITS_PER_DAY - 1) + 5) % t.doctors.length];
      rows.push({
        planId: plan.id,
        date: dayToDate(day),
        doctorId: missed.id,
        status: "MISSED",
      });
    }
  }
  await db.tourPlanItem.createMany({ data: rows, skipDuplicates: true });
  return items;
}

const dayNumber = (day: string) => Math.floor(dayToDate(day).getTime() / 86_400_000);

async function managerIdOf(t: DemoTerritory): Promise<string> {
  const row = await db.managerAssignment.findFirstOrThrow({
    where: { node: { code: t.areaCode }, endDate: null },
    select: { managerId: true },
  });
  return row.managerId;
}

async function seedAllocations(ctx: DemoContext, managerId: string): Promise<void> {
  const ledger: Prisma.SampleLedgerCreateManyInput[] = [];
  const totals: Prisma.SampleAllocationCreateManyInput[] = [];
  for (const t of ctx.territories)
    for (let m = -ctx.months; m <= 0; m++)
      for (const b of ctx.batches) {
        const month = monthOf(ctx, m);
        const shared = { mpoId: t.mpoId, month, qty: MONTHLY_SAMPLES };
        ledger.push({
          ...shared,
          batchId: b.id,
          type: "ALLOCATE",
          createdById: managerId,
          createdAt: at(`${month}-01`, 0, 1),
        });
        totals.push({ ...shared, productId: b.productId });
      }
  await db.sampleLedger.createMany({ data: ledger });
  await db.sampleAllocation.createMany({ data: totals });
}

/** Plans, visits with reports and samples, and attendance, up to this minute. */
export async function seedField(ctx: DemoContext): Promise<void> {
  await seedAllocations(ctx, ctx.users.find((u) => u.role === "PRODUCT_MANAGER")!.id);
  const rows: Rows = { visits: [], products: [], samples: [], ledger: [], attendance: [] };
  for (const t of ctx.territories) {
    const plan = await seedPlan(ctx, t);
    for (const day of recentDays(ctx, ctx.months * 30)) {
      if (!isWorkday(day)) continue;
      const dayIndex = dayNumber(day);
      // The first visit is sometimes after ten: a late start in the attendance report.
      const first = between(ctx, 9 * 60 + 10, 10 * 60 + 15);
      for (let n = 0; n < VISITS_PER_DAY; n++) {
        const start = at(day, 0, first + n * 95);
        if (start > ctx.now) break;
        // A visit that began minutes ago is still going on.
        const open = ctx.now.getTime() - start.getTime() < 20 * 60_000;
        const planItemId = plan.get(`${day}:${n}`) ?? null;
        addVisit(ctx, rows, t, { start, dayIndex, n, planItemId, open });
      }
    }
  }
  await db.dcr.createMany({ data: rows.visits });
  await db.dcrProduct.createMany({ data: rows.products });
  await db.dcrSample.createMany({ data: rows.samples });
  await db.sampleLedger.createMany({ data: rows.ledger });
  await db.attendance.createMany({ data: rows.attendance });
  const visitedToday = rows.visits.flatMap((v) =>
    v.planItemId && dhakaDate(v.checkInAt as Date) === ctx.today ? [v.planItemId] : [],
  );
  await db.tourPlanItem.updateMany({
    where: { id: { in: visitedToday } },
    data: { status: "VISITED" },
  });
}
