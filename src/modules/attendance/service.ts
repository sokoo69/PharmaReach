/**
 * Attendance: recorded automatically from the first DCR check-in of each Dhaka day; read as a
 * daily table and a monthly summary for the people in the viewer's territory scope (field staff
 * holding a territory). Status rules: ./rules.ts.
 */
import type { SessionUser } from "@/lib/api";
import { addDays, dateToDay, dayToDate, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { isActiveOn } from "@/modules/assignments/effective";
import { getCompanySettings } from "@/modules/settings/service";
import { countStatuses, dayStatus, daysBetween, type DayStatus } from "./rules";
import type { LeaveType } from "@/modules/leave/schema";
import type { DailyAttendance, DailyRow, MonthlyAttendance, MonthRow, Person } from "./schema";

/**
 * Called on every check-in: creates the day's row, or moves it earlier when an offline check-in
 * from earlier that day arrives late. Safe to call twice.
 */
export async function recordAttendance(userId: string, at: Date, dcrId: string): Promise<void> {
  const day = dayToDate(dhakaDate(at));
  await db.attendance.createMany({
    data: [{ userId, day, firstCheckInAt: at, firstDcrId: dcrId }],
    skipDuplicates: true,
  });
  await db.attendance.updateMany({
    where: { userId, day, firstCheckInAt: { gt: at } },
    data: { firstCheckInAt: at, firstDcrId: dcrId },
  });
}

type Assigned = Person & { ranges: { startDate: string; endDate: string | null }[] };

/**
 * Field people (holding a territory) between `from` and `to` whose territory is in the viewer's
 * scope; `only` narrows to given users. The territory shown is the latest in the range.
 */
async function assignedPeople(
  viewer: SessionUser | "self",
  from: string,
  to: string,
  only?: string[],
): Promise<Assigned[]> {
  // "self": the caller reads only their own rows (`only`), whatever their scope.
  const scope = viewer === "self" ? ({ all: true } as const) : await getTerritoryScope(viewer);
  const rows = await db.territoryAssignment.findMany({
    where: {
      startDate: { lte: dayToDate(to) },
      OR: [{ endDate: null }, { endDate: { gt: dayToDate(from) } }],
      ...(!scope.all && { territoryId: { in: scope.territoryIds } }),
      ...(only && { userId: { in: only } }),
      user: { deletedAt: null },
    },
    select: {
      userId: true,
      startDate: true,
      endDate: true,
      user: { select: { name: true } },
      territory: { select: { code: true, name: true } },
    },
    orderBy: { startDate: "asc" },
  });
  const byUser = new Map<string, Assigned>();
  for (const r of rows) {
    const p = byUser.get(r.userId) ?? {
      id: r.userId,
      name: r.user.name,
      territory: null,
      ranges: [],
    };
    p.territory = { code: r.territory.code, name: r.territory.name };
    p.ranges.push({
      startDate: dateToDay(r.startDate),
      endDate: r.endDate ? dateToDay(r.endDate) : null,
    });
    byUser.set(r.userId, p);
  }
  return [...byUser.values()].sort((a, b) => a.name.localeCompare(b.name));
}

async function approvedLeaves(userIds: string[], from: string, to: string) {
  const rows = await db.leaveRequest.findMany({
    where: {
      userId: { in: userIds },
      status: "APPROVED",
      startDate: { lte: dayToDate(to) },
      endDate: { gte: dayToDate(from) },
    },
    select: { userId: true, type: true, startDate: true, endDate: true },
  });
  return rows.map((r) => ({
    userId: r.userId,
    type: r.type as LeaveType,
    startDate: dateToDay(r.startDate),
    endDate: dateToDay(r.endDate),
  }));
}

const leaveOn = (leaves: Awaited<ReturnType<typeof approvedLeaves>>, userId: string, day: string) =>
  leaves.find((l) => l.userId === userId && l.startDate <= day && day <= l.endDate) ?? null;

/** Everyone in scope who held a territory on `day`, with their status and visits. */
export async function dailyAttendance(viewer: SessionUser, day: string): Promise<DailyAttendance> {
  const [settings, people] = await Promise.all([
    getCompanySettings(),
    assignedPeople(viewer, day, day),
  ]);
  const active = people.filter((p) => p.ranges.some((r) => isActiveOn(r, day)));
  const ids = active.map((p) => p.id);
  const [attendance, leaves, visits, valid] = await Promise.all([
    db.attendance.findMany({
      where: { userId: { in: ids }, day: dayToDate(day) },
      select: { userId: true, firstCheckInAt: true },
    }),
    approvedLeaves(ids, day, day),
    db.dcr.groupBy({
      by: ["mpoId"],
      where: { mpoId: { in: ids }, checkInAt: { gte: dhakaDayStart(day), lt: dhakaDayEnd(day) } },
      _count: { _all: true },
    }),
    db.dcr.groupBy({
      by: ["mpoId"],
      where: {
        mpoId: { in: ids },
        valid: true,
        checkInAt: { gte: dhakaDayStart(day), lt: dhakaDayEnd(day) },
      },
      _count: { _all: true },
    }),
  ]);
  const first = new Map(attendance.map((a) => [a.userId, a.firstCheckInAt]));
  const visitsBy = new Map(visits.map((v) => [v.mpoId, v._count._all]));
  const validBy = new Map(valid.map((v) => [v.mpoId, v._count._all]));
  const today = dhakaDate(new Date());
  const counts: Partial<Record<DayStatus, number>> = {};
  const rows: DailyRow[] = active.map((p) => {
    const leave = leaveOn(leaves, p.id, day);
    const status = dayStatus({
      day,
      today,
      weeklyOff: settings.weeklyOff,
      lateAfter: settings.lateAfter,
      firstCheckInAt: first.get(p.id) ?? null,
      onLeave: Boolean(leave),
    });
    counts[status] = (counts[status] ?? 0) + 1;
    return {
      id: p.id,
      name: p.name,
      territory: p.territory,
      status,
      firstCheckInAt: first.get(p.id)?.toISOString() ?? null,
      visits: visitsBy.get(p.id) ?? 0,
      validVisits: validBy.get(p.id) ?? 0,
      leaveType: leave?.type ?? null,
    };
  });
  return { day, rows, counts };
}

/**
 * Month grid and totals. Days a person did not hold a territory are null (not counted). A viewer
 * always sees their own month, even without scope over others.
 */
export async function monthlyAttendance(
  viewer: SessionUser,
  month: string,
  userId?: string,
): Promise<MonthlyAttendance> {
  const from = `${month}-01`;
  const to = addDays(`${addDays(from, 31).slice(0, 7)}-01`, -1);
  const days = daysBetween(from, to);
  const settings = await getCompanySettings();
  const people =
    userId === viewer.id
      ? await assignedPeople("self", from, to, [viewer.id])
      : await assignedPeople(viewer, from, to, userId ? [userId] : undefined);
  if (userId && userId !== viewer.id && !people.length) {
    throw new AppError("NOT_FOUND", "Person not found");
  }
  const ids = people.map((p) => p.id);
  const [attendance, leaves] = await Promise.all([
    db.attendance.findMany({
      where: { userId: { in: ids }, day: { gte: dayToDate(from), lte: dayToDate(to) } },
      select: { userId: true, day: true, firstCheckInAt: true },
    }),
    approvedLeaves(ids, from, to),
  ]);
  const first = new Map(
    attendance.map((a) => [`${a.userId}:${dateToDay(a.day)}`, a.firstCheckInAt]),
  );
  const today = dhakaDate(new Date());
  const rows: MonthRow[] = people.map((p) => {
    const statuses = days.map((day) =>
      p.ranges.some((r) => isActiveOn(r, day))
        ? dayStatus({
            day,
            today,
            weeklyOff: settings.weeklyOff,
            lateAfter: settings.lateAfter,
            firstCheckInAt: first.get(`${p.id}:${day}`) ?? null,
            onLeave: Boolean(leaveOn(leaves, p.id, day)),
          })
        : null,
    );
    return {
      id: p.id,
      name: p.name,
      territory: p.territory,
      counts: countStatuses(statuses.filter((s): s is DayStatus => s !== null)),
      days: statuses,
    };
  });
  return { month, days, rows };
}
