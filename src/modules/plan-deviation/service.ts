import type { SessionUser } from "@/lib/api";
import { dateToDay, dayToDate, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTerritoryScope, inScope } from "@/modules/assignments/scope";
import { getTerritoryAt } from "@/modules/assignments/service";
import { addMonths } from "@/modules/tour-plans/rules";
import { computeDeviation } from "./deviation";
import type { DeviationReport, FieldPerson } from "./schema";

/**
 * Who may see a person's planned vs actual: themselves, or a viewer whose territory scope covers
 * the territory that person holds today (managers above them; org:national sees everyone).
 * Anyone else gets NOT_FOUND.
 */
export async function assertCanViewPerson(viewer: SessionUser, personId: string): Promise<void> {
  if (viewer.id === personId) return;
  const scope = await getTerritoryScope(viewer);
  if (scope.all) return;
  const territory = await getTerritoryAt(personId, new Date());
  if (!territory || !inScope(scope, territory.id)) {
    throw new AppError("NOT_FOUND", "Not found");
  }
}

/** Field people (territory holders today) the viewer may look at, the viewer first if they are one. */
export async function listFieldPeople(viewer: SessionUser): Promise<FieldPerson[]> {
  const scope = await getTerritoryScope(viewer);
  const today = dayToDate(dhakaDate(new Date()));
  const rows = await db.territoryAssignment.findMany({
    where: {
      startDate: { lte: today },
      user: { deletedAt: null },
      AND: [
        { OR: [{ endDate: null }, { endDate: { gt: today } }] },
        scope.all
          ? {}
          : { OR: [{ territoryId: { in: scope.territoryIds } }, { userId: viewer.id }] },
      ],
    },
    select: { user: { select: { id: true, name: true } }, territory: { select: { code: true } } },
  });
  const people = rows.map((r) => ({
    id: r.user.id,
    name: r.user.name,
    territoryCode: r.territory.code,
  }));
  return people.sort(
    (a, b) =>
      Number(b.id === viewer.id) - Number(a.id === viewer.id) || a.name.localeCompare(b.name),
  );
}

/** Planned vs actual for one person and month, day by day. Reads visits through Dcr.planItemId. */
export async function getDeviation(
  viewer: SessionUser,
  personId: string,
  month: string,
): Promise<DeviationReport> {
  await assertCanViewPerson(viewer, personId);
  const person = await db.user.findFirst({
    where: { id: personId },
    select: { id: true, name: true },
  });
  if (!person) throw new AppError("NOT_FOUND", "Not found");

  const plan = await db.tourPlan.findFirst({
    where: { ownerId: personId, month },
    select: {
      id: true,
      status: true,
      items: { select: { id: true, date: true, doctorId: true, pharmacyId: true } },
    },
  });
  const items = (plan?.items ?? []).map((i) => ({ ...i, date: dateToDay(i.date) }));
  const itemIds = items.map((i) => i.id);

  // Visits this month, plus visits in other months linked to this month's items (late visits).
  const visits = await db.dcr.findMany({
    where: {
      mpoId: personId,
      OR: [
        {
          checkInAt: {
            gte: dhakaDayStart(`${month}-01`),
            lt: dhakaDayStart(`${addMonths(month, 1)}-01`),
          },
        },
        ...(itemIds.length ? [{ planItemId: { in: itemIds } }] : []),
      ],
    },
    select: {
      id: true,
      checkInAt: true,
      planItemId: true,
      valid: true,
      doctorId: true,
      pharmacyId: true,
    },
    orderBy: { checkInAt: "asc" },
  });

  const { days, totals } = computeDeviation({
    month,
    today: dhakaDate(new Date()),
    items,
    visits: visits.map((v) => ({
      ...v,
      date: dhakaDate(v.checkInAt),
      checkInAt: v.checkInAt.toISOString(),
    })),
  });

  // Names for everything referenced, including since-deleted records (history stays readable).
  const doctorIds = new Set<string>();
  const pharmacyIds = new Set<string>();
  for (const x of [...items, ...visits]) {
    if (x.doctorId) doctorIds.add(x.doctorId);
    if (x.pharmacyId) pharmacyIds.add(x.pharmacyId);
  }
  const [doctors, pharmacies] = await Promise.all([
    db.doctor.findMany({
      where: { id: { in: [...doctorIds] } },
      select: { id: true, name: true, doctorClass: true, specialty: true },
    }),
    db.pharmacy.findMany({
      where: { id: { in: [...pharmacyIds] } },
      select: { id: true, name: true, address: true },
    }),
  ]);

  return {
    mpo: person,
    month,
    plan: plan ? { id: plan.id, status: plan.status } : null,
    days,
    totals,
    doctors: Object.fromEntries(doctors.map(({ id, ...d }) => [id, d])),
    pharmacies: Object.fromEntries(pharmacies.map(({ id, ...p }) => [id, p])),
  };
}
