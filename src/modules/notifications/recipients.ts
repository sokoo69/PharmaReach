/** Who should hear about something. All return active users of the current company. */
import { dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import type { Permission } from "@/lib/permissions";
import { findApprover } from "@/modules/tour-plans/approver";

const active = { status: "ACTIVE", deletedAt: null } as const;

export async function usersWithPermission(permission: Permission): Promise<string[]> {
  const rows = await db.user.findMany({
    where: {
      ...active,
      userRoles: {
        some: { role: { deletedAt: null, permissions: { some: { permission } } } },
      },
    },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

/** People assigned to the depot today. */
export async function depotStaff(depotId: string): Promise<string[]> {
  const today = dayToDate(dhakaDate(new Date()));
  const rows = await db.depotAssignment.findMany({
    where: {
      depotId,
      startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gt: today } }],
      user: active,
    },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** The manager above this person, or nobody when the chain is vacant. */
export async function managerOf(userId: string): Promise<string | null> {
  return findApprover(userId).catch(() => null);
}
