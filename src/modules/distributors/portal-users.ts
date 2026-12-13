/** Who may open the portal for a distributor. Effective-dated like depot staff. */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { getTenantId } from "@/lib/tenant-context";
import type { PortalUsersDto } from "./schema";
import { getDistributor } from "./service";

const todayDate = () => dayToDate(dhakaDate(new Date()));

/** Only people whose role gives portal access can be linked. */
const eligible = {
  status: "ACTIVE" as const,
  deletedAt: null,
  userRoles: {
    some: {
      role: { deletedAt: null, permissions: { some: { permission: PERMS.distributor.portal } } },
    },
  },
};

export async function listPortalUsers(
  actor: SessionUser,
  distributorId: string,
): Promise<PortalUsersDto> {
  await getDistributor(actor, distributorId); // 404 outside the actor's depots
  const person = { select: { id: true, name: true, phone: true, email: true } } as const;
  const [links, candidates] = await Promise.all([
    db.distributorUser.findMany({
      where: { distributorId, endDate: null },
      select: { id: true, startDate: true, user: person },
      orderBy: { startDate: "asc" },
    }),
    db.user.findMany({
      where: { ...eligible, distributorUsers: { none: { endDate: null } } },
      select: person.select,
      orderBy: { name: "asc" },
      take: 500,
    }),
  ]);
  return {
    users: links.map((l) => ({ id: l.id, user: l.user, since: dateToDay(l.startDate) })),
    candidates,
  };
}

/** From today. Locks the user row so two links at once cannot both stay open. */
export async function linkUser(
  actor: SessionUser,
  distributorId: string,
  userId: string,
  meta: RequestMeta,
): Promise<PortalUsersDto> {
  await getDistributor(actor, distributorId);
  const person = await db.user.findFirst({
    where: { id: userId, ...eligible },
    select: { id: true },
  });
  if (!person) {
    throw new AppError("VALIDATION", "Choose a user with the Distributor role", {
      reason: "not_eligible",
    });
  }
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${userId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
    const open = await tx.distributorUser.findFirst({
      where: { userId, endDate: null },
      select: { id: true },
    });
    if (open) {
      throw new AppError("CONFLICT", "This user already works for a distributor", {
        reason: "already_linked",
      });
    }
    await tx.distributorUser.create({ data: { userId, distributorId, startDate: todayDate() } });
  });
  await audit(actor, meta, {
    entity: "DistributorUser",
    entityId: distributorId,
    action: "distributor.link_user",
    after: { userId, distributorId, startDate: dateToDay(todayDate()) },
  });
  return listPortalUsers(actor, distributorId);
}

/** Ends access today; the row stays as history. */
export async function unlinkUser(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<PortalUsersDto> {
  const row = await db.distributorUser.findFirst({
    where: { id, endDate: null },
    select: { id: true, userId: true, distributorId: true },
  });
  if (!row) throw new AppError("NOT_FOUND", "Link not found");
  await getDistributor(actor, row.distributorId);
  await db.distributorUser.update({ where: { id }, data: { endDate: todayDate() } });
  await audit(actor, meta, {
    entity: "DistributorUser",
    entityId: row.distributorId,
    action: "distributor.unlink_user",
    before: { userId: row.userId },
    after: { endDate: dateToDay(todayDate()) },
  });
  return listPortalUsers(actor, row.distributorId);
}
