/**
 * Scheduled reminders, run by the worker for every active company (queue "reminders"). Each one
 * carries a dedupeKey with its day, so a retried or repeated job never reminds twice.
 */
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import type { ReminderJobName } from "@/lib/queue";
import { runWithTenant } from "@/lib/tenant-context";
import { notify } from "@/modules/notifications/notify";
import { managerOf, usersWithPermission } from "@/modules/notifications/recipients";
import { getCompanySettings } from "@/modules/settings/service";
import { weekdayOf } from "@/modules/tour-plans/rules";
import { upcomingOccasions } from "@/modules/visit-plan/plan";
import { pendingByApprover, planReminderMonth, type PendingKind } from "./rules";

/** Who holds which territory on a day. */
function holders(today: string) {
  const day = dayToDate(today);
  return db.territoryAssignment.findMany({
    where: {
      startDate: { lte: day },
      OR: [{ endDate: null }, { endDate: { gt: day } }],
      user: { status: "ACTIVE", deletedAt: null },
    },
    select: { userId: true, territoryId: true },
  });
}

/** Doctors with a birthday or anniversary today → the MPO holding their territory. */
export async function remindOccasions(today: string): Promise<void> {
  const seats = await holders(today);
  if (!seats.length) return;
  const mpoOf = new Map<string, string[]>();
  for (const s of seats) mpoOf.set(s.territoryId, [...(mpoOf.get(s.territoryId) ?? []), s.userId]);
  const doctors = await db.doctor.findMany({
    where: {
      deletedAt: null,
      territoryId: { in: [...mpoOf.keys()] },
      OR: [{ birthday: { not: null } }, { anniversary: { not: null } }],
    },
    select: { id: true, name: true, territoryId: true, birthday: true, anniversary: true },
  });
  const territoryOf = new Map(doctors.map((d) => [d.id, d.territoryId]));
  const occasions = upcomingOccasions(
    doctors.map((d) => ({
      id: d.id,
      name: d.name,
      territoryCode: "",
      birthday: d.birthday && dateToDay(d.birthday),
      anniversary: d.anniversary && dateToDay(d.anniversary),
    })),
    today,
    1,
  );
  for (const o of occasions) {
    const birthday = o.kind === "BIRTHDAY";
    await notify({
      type: birthday ? "reminder.doctor_birthday" : "reminder.doctor_anniversary",
      to: mpoOf.get(territoryOf.get(o.doctorId) ?? "") ?? [],
      params: { doctor: o.name },
      dedupeKey: `reminder.${o.kind}:${o.doctorId}:${today}`,
    });
  }
}

/** One message per manager with how many requests wait for them. Not on the weekly day off. */
export async function remindApprovals(today: string): Promise<void> {
  const { weeklyOff } = await getCompanySettings();
  if (weeklyOff.includes(weekdayOf(today))) return;
  const [plans, counts, leaves, expenses] = await Promise.all([
    db.tourPlan.findMany({ where: { status: "SUBMITTED" }, select: { approverId: true } }),
    db.sampleCount.findMany({ where: { status: "SUBMITTED" }, select: { approverId: true } }),
    db.leaveRequest.findMany({ where: { status: "PENDING" }, select: { userId: true } }),
    db.expense.findMany({ where: { status: "SUBMITTED" }, select: { mpoId: true } }),
  ]);
  // Leave and expenses have no stored approver: the manager above the person today.
  const managers = new Map<string, string | null>();
  for (const id of new Set([...leaves.map((l) => l.userId), ...expenses.map((e) => e.mpoId)])) {
    managers.set(id, await managerOf(id));
  }
  const row = (kind: PendingKind) => (approverId: string | null | undefined) => ({
    kind,
    approverId: approverId ?? null,
  });
  const waiting = pendingByApprover([
    ...plans.map((p) => row("plans")(p.approverId)),
    ...leaves.map((l) => row("leaves")(managers.get(l.userId))),
    ...expenses.map((e) => row("expenses")(managers.get(e.mpoId))),
    ...counts.map((c) => row("counts")(c.approverId)),
  ]);
  for (const [approverId, params] of waiting) {
    await notify({
      type: "reminder.approvals",
      to: [approverId],
      params,
      dedupeKey: `reminder.approvals:${today}`,
    });
  }
}

/** MPOs whose plan for the month is missing, still a draft or sent back (see planReminderMonth). */
export async function remindMissingPlans(today: string): Promise<void> {
  const month = planReminderMonth(today);
  if (!month) return;
  const [seats, planners, done] = await Promise.all([
    holders(today),
    usersWithPermission(PERMS.tourplan.create),
    db.tourPlan.findMany({
      where: { month, status: { in: ["SUBMITTED", "APPROVED"] } },
      select: { ownerId: true },
    }),
  ]);
  const may = new Set(planners);
  const submitted = new Set(done.map((p) => p.ownerId));
  await notify({
    type: "reminder.plan_missing",
    to: seats.map((s) => s.userId).filter((id) => may.has(id) && !submitted.has(id)),
    params: { month },
    dedupeKey: `reminder.plan_missing:${month}:${today}`,
  });
}

const JOBS: Record<ReminderJobName, (today: string) => Promise<void>> = {
  occasions: remindOccasions,
  approvals: remindApprovals,
  plans: remindMissingPlans,
};

/**
 * One reminder for every active company. A company that fails does not stop the others; the job
 * then fails so BullMQ retries it (safe: dedupeKey).
 */
export async function runReminders(
  name: ReminderJobName,
  today = dhakaDate(new Date()),
): Promise<void> {
  const tenants = await unscopedDb.tenant.findMany({
    where: { status: "ACTIVE", deletedAt: null },
    select: { id: true },
  });
  const failed: string[] = [];
  for (const t of tenants) {
    try {
      await runWithTenant(t.id, () => JOBS[name](today));
    } catch (err) {
      failed.push(t.id);
      console.error(`[reminders] ${name} ${t.id} failed`, err);
    }
  }
  if (failed.length) throw new Error(`${name} failed for ${failed.length} companies`);
}
