import { db } from "@/lib/db";
import type { PlanEventDto } from "./schema";

/** Status history of a plan, oldest first. */
export async function planHistory(planId: string): Promise<PlanEventDto[]> {
  const events = await db.tourPlanEvent.findMany({
    where: { planId },
    select: { type: true, comment: true, createdAt: true, actor: { select: { name: true } } },
    orderBy: { createdAt: "asc" },
  });
  return events.map((e) => ({
    type: e.type,
    comment: e.comment,
    actor: e.actor.name,
    createdAt: e.createdAt.toISOString(),
  }));
}
