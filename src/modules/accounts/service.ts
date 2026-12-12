/**
 * Accounts / HR dashboard: claims to pay, incentive payout per month and attendance, company-wide
 * (the route asks for org:national). Only reads; paying happens in expenses and incentives.
 */
import type { SessionUser } from "@/lib/api";
import { addDays, dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { dailyAttendance, monthlyAttendance } from "@/modules/attendance/service";
import { pct } from "@/modules/reports/rules";
import type {
  AccountsOverview,
  AttendanceOverview,
  ClaimTotals,
  PayoutRow,
  PendingExpenseRow,
} from "./schema";

export const PAYOUT_MONTHS = 6;
const TOP_ABSENTEES = 5;
const ZERO = new Prisma.Decimal(0);

/** `month` and the months before it, newest first. */
export function recentMonths(month: string, n: number): string[] {
  const out: string[] = [];
  for (let m = month; out.length < n; m = addDays(`${m}-01`, -1).slice(0, 7)) out.push(m);
  return out;
}

const monthDays = (month: string) => ({
  gte: dayToDate(`${month}-01`),
  lt: dayToDate(`${addDays(`${month}-01`, 31).slice(0, 7)}-01`),
});

/** Every claim not paid yet, whatever its month: an old one must not drop out of sight. */
async function pendingExpenses(month: string): Promise<AccountsOverview["expenses"]> {
  const [groups, paid] = await Promise.all([
    db.expense.groupBy({
      by: ["mpoId", "status"],
      where: { status: { in: ["SUBMITTED", "APPROVED"] } },
      _count: { _all: true },
      _sum: { total: true },
      _min: { day: true },
    }),
    db.expense.aggregate({
      where: { status: "REIMBURSED", reimbursedOn: monthDays(month) },
      _count: { _all: true },
      _sum: { total: true },
    }),
  ]);
  const people = await db.user.findMany({
    where: { id: { in: [...new Set(groups.map((g) => g.mpoId))] } },
    select: { id: true, name: true },
  });
  const totals = (status: "SUBMITTED" | "APPROVED", mpoId?: string): ClaimTotals => {
    const mine = groups.filter((g) => g.status === status && (!mpoId || g.mpoId === mpoId));
    return {
      count: mine.reduce((n, g) => n + g._count._all, 0),
      total: mine.reduce((n, g) => n.plus(g._sum.total ?? ZERO), ZERO).toFixed(2),
    };
  };
  const rows = people.map((p): PendingExpenseRow => {
    const days = groups.filter((g) => g.mpoId === p.id).map((g) => dateToDay(g._min.day!));
    return {
      mpo: p,
      waiting: totals("SUBMITTED", p.id),
      payable: totals("APPROVED", p.id),
      oldestDay: days.sort()[0]!,
    };
  });
  return {
    waiting: totals("SUBMITTED"),
    payable: totals("APPROVED"),
    reimbursed: { count: paid._count._all, total: (paid._sum.total ?? ZERO).toFixed(2) },
    rows: rows.sort(
      (a, b) =>
        Number(b.payable.count > 0) - Number(a.payable.count > 0) ||
        a.oldestDay.localeCompare(b.oldestDay) ||
        a.mpo.name.localeCompare(b.mpo.name),
    ),
  };
}

async function payouts(month: string): Promise<PayoutRow[]> {
  const months = recentMonths(month, PAYOUT_MONTHS);
  const [periods, results, disputes] = await Promise.all([
    db.incentivePeriod.findMany({
      where: { month: { in: months } },
      select: {
        month: true,
        status: true,
        paidOn: true,
        paymentRef: true,
        paidBy: { select: { name: true } },
      },
    }),
    db.incentiveResult.groupBy({
      by: ["month"],
      where: { month: { in: months }, amount: { gt: 0 } },
      _count: { _all: true },
      _sum: { amount: true },
    }),
    db.incentiveDispute.groupBy({
      by: ["month"],
      where: { month: { in: months }, status: "OPEN" },
      _count: { _all: true },
    }),
  ]);
  return months.map((m) => {
    const p = periods.find((x) => x.month === m);
    const r = results.find((x) => x.month === m);
    return {
      month: m,
      status: p?.status ?? "OPEN",
      people: r?._count._all ?? 0,
      total: (r?._sum.amount ?? ZERO).toFixed(2),
      openDisputes: disputes.find((x) => x.month === m)?._count._all ?? 0,
      paid: p?.paidOn
        ? { on: dateToDay(p.paidOn), reference: p.paymentRef ?? "", by: p.paidBy?.name ?? "" }
        : null,
    };
  });
}

async function attendance(viewer: SessionUser, month: string): Promise<AttendanceOverview> {
  const [today, grid, pendingLeave] = await Promise.all([
    dailyAttendance(viewer, dhakaDate(new Date())),
    monthlyAttendance(viewer, month),
    db.leaveRequest.count({ where: { status: "PENDING" } }),
  ]);
  const sum = { workdays: 0, present: 0, late: 0, onLeave: 0, absent: 0 };
  for (const r of grid.rows) {
    sum.workdays += r.counts.workdays;
    sum.present += r.counts.PRESENT;
    sum.late += r.counts.LATE;
    sum.onLeave += r.counts.ON_LEAVE;
    sum.absent += r.counts.ABSENT;
  }
  return {
    today: today.counts,
    month: sum,
    ratePct: pct(sum.present + sum.late, sum.workdays - sum.onLeave),
    absentees: grid.rows
      .filter((r) => r.counts.ABSENT > 0)
      .sort((a, b) => b.counts.ABSENT - a.counts.ABSENT || a.name.localeCompare(b.name))
      .slice(0, TOP_ABSENTEES)
      .map((r) => ({
        id: r.id,
        name: r.name,
        territory: r.territory?.code ?? null,
        absent: r.counts.ABSENT,
        late: r.counts.LATE,
      })),
    pendingLeave,
  };
}

export async function accountsOverview(
  viewer: SessionUser,
  month: string,
): Promise<AccountsOverview> {
  const [expenses, paid, people] = await Promise.all([
    pendingExpenses(month),
    payouts(month),
    attendance(viewer, month),
  ]);
  return { month, expenses, payouts: paid, attendance: people };
}
