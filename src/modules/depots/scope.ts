import { dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import { can, type PermissionHolder } from "@/lib/rbac";

/**
 * Which depots a user may see: org:national or depot:manage → all; anyone else → the depot they
 * are assigned to today (Depot Manager and staff). No assignment → none (deny by default).
 */
export type DepotScope = { all: true } | { all: false; depotIds: string[] };

export async function getDepotScope(user: PermissionHolder & { id: string }): Promise<DepotScope> {
  if (can(user, PERMS.org.national) || can(user, PERMS.depot.manage)) return { all: true };
  const today = dayToDate(dhakaDate(new Date()));
  const rows = await db.depotAssignment.findMany({
    where: {
      userId: user.id,
      startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gt: today } }],
    },
    select: { depotId: true },
  });
  return { all: false, depotIds: rows.map((r) => r.depotId) };
}

/** Prisma where fragment for rows with a depotId column. */
export const depotWhere = (scope: DepotScope): { depotId?: { in: string[] } } =>
  scope.all ? {} : { depotId: { in: scope.depotIds } };

export const depotInScope = (scope: DepotScope, depotId: string): boolean =>
  scope.all || scope.depotIds.includes(depotId);
