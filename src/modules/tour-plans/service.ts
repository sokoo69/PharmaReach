import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import type { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { getTerritoryAt } from "@/modules/assignments/service";
import { chamberSchema, WEEKDAYS, type Weekday } from "@/modules/doctors/schema";
import { getCompanySettings } from "@/modules/settings/service";
import { notify } from "@/modules/notifications/notify";
import { z } from "zod";
import { findApprover } from "./approver";
import { planHistory } from "./history";
import { frequencyWarnings, normalizeItems, plannableMonths } from "./rules";
import {
  MAX_ITEMS_PER_DAY,
  type PlanItem,
  type PlanningOptions,
  type TourPlanDto,
  type TourPlanStatus,
  type TourPlanSummary,
} from "./schema";

/** Statuses in which the owner may change items (a rejected plan is fixed and resubmitted). */
export const EDITABLE: ReadonlySet<TourPlanStatus> = new Set(["DRAFT", "REJECTED"]);

const chamberDays = z.array(chamberSchema.pick({ hours: true })).catch([]);

function assertPlannable(month: string): void {
  if (!plannableMonths(dhakaDate(new Date())).includes(month)) {
    throw new AppError("VALIDATION", "This month cannot be planned", { reason: "month_closed" });
  }
}

/** Doctors and pharmacies the user may plan (their territory scope). */
export async function getPlanningOptions(user: SessionUser): Promise<PlanningOptions> {
  const scope = await getTerritoryScope(user);
  const where = { deletedAt: null, ...territoryWhere(scope) };
  const [doctors, pharmacies, settings, own] = await Promise.all([
    db.doctor.findMany({
      where,
      select: {
        id: true,
        name: true,
        specialty: true,
        doctorClass: true,
        chambers: true,
        territoryId: true,
        territory: { select: { code: true } },
      },
      orderBy: { name: "asc" },
    }),
    db.pharmacy.findMany({
      where: { ...where, status: { not: "INACTIVE" } },
      select: { id: true, name: true, address: true, territory: { select: { code: true } } },
      orderBy: { name: "asc" },
    }),
    getCompanySettings(),
    getTerritoryAt(user.id, new Date()),
  ]);
  return {
    doctors: doctors.map((d) => {
      const days = new Set<Weekday>(
        chamberDays.parse(d.chambers).flatMap((c) => c.hours.flatMap((h) => h.days)),
      );
      return {
        id: d.id,
        name: d.name,
        specialty: d.specialty,
        doctorClass: d.doctorClass,
        territoryCode: d.territory.code,
        days: WEEKDAYS.filter((w) => days.has(w)),
      };
    }),
    pharmacies: pharmacies.map((p) => ({
      id: p.id,
      name: p.name,
      address: p.address,
      territoryCode: p.territory.code,
    })),
    visitsPerMonth: settings.visitsPerMonth,
    // Frequency applies to the MPO's own territory; managers' plans are not checked.
    frequencyDoctorIds: own ? doctors.filter((d) => d.territoryId === own.id).map((d) => d.id) : [],
  };
}

/** Frequency warnings for the plan owner's own territory (none for managers). */
export async function warningsFor(ownerId: string, items: PlanItem[]) {
  const own = await getTerritoryAt(ownerId, new Date());
  if (!own) return [];
  const [doctors, settings] = await Promise.all([
    db.doctor.findMany({
      where: { territoryId: own.id, deletedAt: null },
      select: { id: true, name: true, doctorClass: true },
    }),
    getCompanySettings(),
  ]);
  return frequencyWarnings(doctors, items, settings.visitsPerMonth);
}

const planSelect = {
  id: true,
  month: true,
  status: true,
  submittedAt: true,
  approver: { select: { id: true, name: true } },
  items: {
    select: { date: true, doctorId: true, pharmacyId: true },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  },
} satisfies Prisma.TourPlanSelect;

async function findMine(user: SessionUser, month: string) {
  return db.tourPlan.findFirst({ where: { ownerId: user.id, month }, select: planSelect });
}

export async function getMyPlan(user: SessionUser, month: string): Promise<TourPlanDto> {
  const plan = await findMine(user, month);
  const items: PlanItem[] = (plan?.items ?? []).map((i) => ({ ...i, date: dateToDay(i.date) }));
  const status = plan?.status ?? "DRAFT";
  return {
    id: plan?.id ?? null,
    month,
    status,
    submittedAt: plan?.submittedAt?.toISOString() ?? null,
    editable: EDITABLE.has(status) && plannableMonths(dhakaDate(new Date())).includes(month),
    items,
    warnings: await warningsFor(user.id, items),
    approver: plan?.approver ?? null,
    history: plan ? await planHistory(plan.id) : [],
  };
}

export async function listMyPlans(user: SessionUser): Promise<TourPlanSummary[]> {
  const plans = await db.tourPlan.findMany({
    where: { ownerId: user.id },
    select: {
      id: true,
      month: true,
      status: true,
      submittedAt: true,
      _count: { select: { items: true } },
    },
    orderBy: { month: "desc" },
    take: 24,
  });
  return plans.map((p) => ({
    id: p.id,
    month: p.month,
    status: p.status,
    itemCount: p._count.items,
    submittedAt: p.submittedAt?.toISOString() ?? null,
  }));
}

/** Every doctor/pharmacy must be active and inside the user's territory scope. */
async function assertTargets(user: SessionUser, items: PlanItem[]): Promise<void> {
  const scope = territoryWhere(await getTerritoryScope(user));
  const doctorIds = [...new Set(items.flatMap((i) => (i.doctorId ? [i.doctorId] : [])))];
  const pharmacyIds = [...new Set(items.flatMap((i) => (i.pharmacyId ? [i.pharmacyId] : [])))];
  const [doctors, pharmacies] = await Promise.all([
    db.doctor.count({ where: { id: { in: doctorIds }, deletedAt: null, ...scope } }),
    db.pharmacy.count({ where: { id: { in: pharmacyIds }, deletedAt: null, ...scope } }),
  ]);
  if (doctors !== doctorIds.length || pharmacies !== pharmacyIds.length) {
    throw new AppError("VALIDATION", "Some doctors or pharmacies are not in your area", {
      reason: "target_out_of_scope",
    });
  }
  const perDay = new Map<string, number>();
  for (const i of items) perDay.set(i.date, (perDay.get(i.date) ?? 0) + 1);
  if ([...perDay.values()].some((n) => n > MAX_ITEMS_PER_DAY)) {
    throw new AppError("VALIDATION", "Too many calls on one day", { reason: "day_limit" });
  }
}

/** Save the draft (creates the plan on first save). The given items become the plan's items. */
export async function saveMyPlan(
  user: SessionUser,
  month: string,
  input: PlanItem[],
  meta: RequestMeta,
): Promise<TourPlanDto> {
  assertPlannable(month);
  const items = normalizeItems(month, input);
  await assertTargets(user, items);

  const before = await findMine(user, month);
  if (before && !EDITABLE.has(before.status)) {
    throw new AppError("CONFLICT", "This plan can no longer be edited", { reason: "not_editable" });
  }
  const planId = await db.$transaction(async (tx) => {
    const plan =
      before ??
      (await tx.tourPlan.create({ data: { ownerId: user.id, month }, select: { id: true } }));
    // Diff instead of replace: unchanged items keep their ids, so visits (Dcr.planItemId) stay
    // linked when a rejected plan is edited. A removed item's visits become unplanned (SetNull).
    const key = (i: { date: string; doctorId: string | null; pharmacyId: string | null }) =>
      `${i.date}|${i.doctorId ?? ""}|${i.pharmacyId ?? ""}`;
    const existing = await tx.tourPlanItem.findMany({
      where: { planId: plan.id },
      select: { id: true, date: true, doctorId: true, pharmacyId: true },
    });
    const wanted = new Set(items.map(key));
    const have = new Set(existing.map((e) => key({ ...e, date: dateToDay(e.date) })));
    const removed = existing.filter((e) => !wanted.has(key({ ...e, date: dateToDay(e.date) })));
    if (removed.length) {
      await tx.tourPlanItem.deleteMany({ where: { id: { in: removed.map((e) => e.id) } } });
    }
    await tx.tourPlanItem.createMany({
      data: items
        .filter((i) => !have.has(key(i)))
        .map((i) => ({
          planId: plan.id,
          date: dayToDate(i.date),
          doctorId: i.doctorId ?? null,
          pharmacyId: i.pharmacyId ?? null,
        })),
    });
    return plan.id;
  });
  await audit(user, meta, {
    entity: "TourPlan",
    entityId: planId,
    action: before ? "tourplan.update" : "tourplan.create",
    before: before ? { month, items: before.items.length } : null,
    after: { month, items: items.length },
  });
  return getMyPlan(user, month);
}

/**
 * DRAFT / REJECTED → SUBMITTED, routed to the nearest manager above the owner (./approver.ts).
 * Frequency warnings do not block; an empty plan does.
 */
export async function submitMyPlan(
  user: SessionUser,
  month: string,
  meta: RequestMeta,
): Promise<TourPlanDto> {
  assertPlannable(month);
  const plan = await findMine(user, month);
  if (!plan || plan.items.length === 0) {
    throw new AppError("VALIDATION", "Add at least one call before submitting", {
      reason: "empty",
    });
  }
  const approverId = await findApprover(user.id);
  await db.$transaction(async (tx) => {
    const moved = await tx.tourPlan.updateMany({
      where: { id: plan.id, status: { in: [...EDITABLE] } },
      data: { status: "SUBMITTED", submittedAt: new Date(), approverId, decidedAt: null },
    });
    if (moved.count === 0) {
      throw new AppError("CONFLICT", "This plan was already submitted", { reason: "not_editable" });
    }
    await tx.tourPlanEvent.create({
      data: { planId: plan.id, actorId: user.id, type: "SUBMITTED" },
    });
  });
  await audit(user, meta, {
    entity: "TourPlan",
    entityId: plan.id,
    action: "tourplan.submit",
    before: { status: plan.status },
    after: { status: "SUBMITTED", approverId },
  });
  await notify({
    type: "tourplan.submitted",
    to: [approverId],
    params: { name: user.name ?? "", month },
    actorId: user.id,
  });
  return getMyPlan(user, month);
}

/** SUBMITTED → DRAFT by the owner (e.g. to change it, or when the approver has moved on). */
export async function withdrawMyPlan(
  user: SessionUser,
  month: string,
  meta: RequestMeta,
): Promise<TourPlanDto> {
  const plan = await findMine(user, month);
  if (!plan) throw new AppError("NOT_FOUND", "Plan not found");
  await db.$transaction(async (tx) => {
    const moved = await tx.tourPlan.updateMany({
      where: { id: plan.id, status: "SUBMITTED" },
      data: { status: "DRAFT", approverId: null },
    });
    if (moved.count === 0) {
      throw new AppError("CONFLICT", "Only a submitted plan can be withdrawn", {
        reason: "not_submitted",
      });
    }
    await tx.tourPlanEvent.create({
      data: { planId: plan.id, actorId: user.id, type: "WITHDRAWN" },
    });
  });
  await audit(user, meta, {
    entity: "TourPlan",
    entityId: plan.id,
    action: "tourplan.withdraw",
    before: { status: "SUBMITTED" },
    after: { status: "DRAFT" },
  });
  return getMyPlan(user, month);
}
