import { dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";

export type PortalDistributor = {
  id: string;
  code: string;
  name: string;
  depot: { name: string; phone: string | null };
};

/** The distributor this user works for today, or null (no link, ended, inactive or deleted). */
export async function distributorOf(userId: string): Promise<PortalDistributor | null> {
  const today = dayToDate(dhakaDate(new Date()));
  const link = await db.distributorUser.findFirst({
    where: {
      userId,
      startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gt: today } }],
      distributor: { status: "ACTIVE", deletedAt: null },
    },
    select: {
      distributor: {
        select: {
          id: true,
          code: true,
          name: true,
          depot: { select: { name: true, phone: true } },
        },
      },
    },
    orderBy: { startDate: "desc" },
  });
  return link?.distributor ?? null;
}

/** Every portal call starts here: the id never comes from the request. */
export async function requireDistributor(userId: string): Promise<PortalDistributor> {
  const d = await distributorOf(userId);
  if (!d) {
    throw new AppError("FORBIDDEN", "Your account is not linked to an active distributor", {
      reason: "not_linked",
    });
  }
  return d;
}

/** Portal users of a distributor today. */
export async function distributorUserIds(distributorId: string): Promise<string[]> {
  const today = dayToDate(dhakaDate(new Date()));
  const rows = await db.distributorUser.findMany({
    where: {
      distributorId,
      startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gt: today } }],
    },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}
