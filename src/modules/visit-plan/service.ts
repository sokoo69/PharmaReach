import type { SessionUser } from "@/lib/api";
import { dateToDay, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { getTerritoryAt } from "@/modules/assignments/service";
import { getCompanySettings } from "@/modules/settings/service";
import { monthRange, planVisits, upcomingOccasions } from "./plan";
import type { OccasionDto, VisitPlan } from "./schema";
import { countDoctorVisits } from "./visit-counts";

/**
 * Doctors the MPO still has to visit this month in the territory they hold today, with DUE /
 * OVERDUE status from the class frequency in company settings (rules: ./plan.ts).
 */
export async function getVisitPlan(mpoId: string, now: Date = new Date()): Promise<VisitPlan> {
  const today = dhakaDate(now);
  const { month, from, to } = monthRange(today);
  const territory = await getTerritoryAt(mpoId, now);
  if (!territory) return { month, territory: null, rows: [], completed: 0 };

  const [settings, doctors] = await Promise.all([
    getCompanySettings(),
    db.doctor.findMany({
      where: { territoryId: territory.id, deletedAt: null },
      select: { id: true, name: true, doctorClass: true, specialty: true },
    }),
  ]);
  const visits = await countDoctorVisits(
    mpoId,
    doctors.map((d) => d.id),
    { from, to },
  );
  const rows = planVisits({ doctors, visits, visitsPerMonth: settings.visitsPerMonth, today });
  const withVisitsDue = doctors.filter((d) => settings.visitsPerMonth[d.doctorClass] > 0).length;
  return { month, territory, rows, completed: withVisitsDue - rows.length };
}

/** Birthdays and anniversaries in the next `days` days for doctors in the user's scope. */
export async function getUpcomingOccasions(
  user: SessionUser,
  now: Date = new Date(),
  days = 7,
): Promise<OccasionDto[]> {
  const scope = await getTerritoryScope(user);
  const doctors = await db.doctor.findMany({
    where: {
      deletedAt: null,
      ...territoryWhere(scope),
      OR: [{ birthday: { not: null } }, { anniversary: { not: null } }],
    },
    select: {
      id: true,
      name: true,
      birthday: true,
      anniversary: true,
      territory: { select: { code: true } },
    },
  });
  return upcomingOccasions(
    doctors.map((d) => ({
      id: d.id,
      name: d.name,
      territoryCode: d.territory.code,
      birthday: d.birthday ? dateToDay(d.birthday) : null,
      anniversary: d.anniversary ? dateToDay(d.anniversary) : null,
    })),
    dhakaDate(now),
    days,
  );
}
