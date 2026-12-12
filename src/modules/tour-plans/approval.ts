import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { chamberSchema, WEEKDAYS, type Weekday } from "@/modules/doctors/schema";
import { notify } from "@/modules/notifications/notify";
import { planHistory } from "./history";
import type { ApprovalQueueItem, PlanItem, ReviewPlanDto } from "./schema";
import { warningsFor } from "./service";

const chamberDays = z.array(chamberSchema.pick({ hours: true })).catch([]);

/** Plans waiting for me, then the ones I decided recently. */
export async function listApprovals(user: SessionUser): Promise<ApprovalQueueItem[]> {
  const select = {
    id: true,
    month: true,
    status: true,
    submittedAt: true,
    decidedAt: true,
    owner: { select: { name: true } },
    _count: { select: { items: true } },
  } as const;
  const [pending, decided] = await Promise.all([
    db.tourPlan.findMany({
      where: { approverId: user.id, status: "SUBMITTED" },
      select,
      orderBy: { submittedAt: "asc" },
    }),
    db.tourPlan.findMany({
      where: { approverId: user.id, status: { in: ["APPROVED", "REJECTED"] } },
      select,
      orderBy: { decidedAt: "desc" },
      take: 20,
    }),
  ]);
  return [...pending, ...decided].map((p) => ({
    id: p.id,
    month: p.month,
    status: p.status,
    owner: p.owner.name,
    itemCount: p._count.items,
    submittedAt: p.submittedAt?.toISOString() ?? null,
    decidedAt: p.decidedAt?.toISOString() ?? null,
  }));
}

/**
 * Who may open a plan by id: its owner, its assigned approver, or a national viewer
 * (org:national + tourplan:read). Everyone else gets NOT_FOUND.
 */
export async function getPlanForReview(user: SessionUser, id: string): Promise<ReviewPlanDto> {
  const national = can(user, PERMS.org.national) && can(user, PERMS.tourplan.read);
  const plan = await db.tourPlan.findFirst({
    where: {
      id,
      ...(national ? {} : { OR: [{ ownerId: user.id }, { approverId: user.id }] }),
    },
    select: {
      id: true,
      month: true,
      status: true,
      ownerId: true,
      submittedAt: true,
      owner: { select: { id: true, name: true } },
      approver: { select: { id: true, name: true } },
      items: {
        select: {
          date: true,
          doctorId: true,
          pharmacyId: true,
          doctor: {
            select: {
              id: true,
              name: true,
              specialty: true,
              doctorClass: true,
              chambers: true,
              territory: { select: { code: true } },
            },
          },
          pharmacy: {
            select: { id: true, name: true, address: true, territory: { select: { code: true } } },
          },
        },
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
      },
    },
  });
  if (!plan) throw new AppError("NOT_FOUND", "Plan not found");

  const items: PlanItem[] = plan.items.map((i) => ({
    date: dateToDay(i.date),
    doctorId: i.doctorId,
    pharmacyId: i.pharmacyId,
  }));
  const doctors = new Map<string, ReviewPlanDto["doctors"][number]>();
  const pharmacies = new Map<string, ReviewPlanDto["pharmacies"][number]>();
  for (const { doctor: d, pharmacy: p } of plan.items) {
    if (d && !doctors.has(d.id)) {
      const days = new Set<Weekday>(
        chamberDays.parse(d.chambers).flatMap((c) => c.hours.flatMap((h) => h.days)),
      );
      doctors.set(d.id, {
        id: d.id,
        name: d.name,
        specialty: d.specialty,
        doctorClass: d.doctorClass,
        territoryCode: d.territory.code,
        days: WEEKDAYS.filter((w) => days.has(w)),
      });
    }
    if (p && !pharmacies.has(p.id)) {
      pharmacies.set(p.id, {
        id: p.id,
        name: p.name,
        address: p.address,
        territoryCode: p.territory.code,
      });
    }
  }
  return {
    id: plan.id,
    month: plan.month,
    status: plan.status,
    owner: plan.owner,
    approver: plan.approver,
    submittedAt: plan.submittedAt?.toISOString() ?? null,
    canDecide:
      plan.status === "SUBMITTED" &&
      plan.approver?.id === user.id &&
      can(user, PERMS.tourplan.approve),
    items,
    doctors: [...doctors.values()],
    pharmacies: [...pharmacies.values()],
    warnings: await warningsFor(plan.ownerId, items),
    history: await planHistory(plan.id),
  };
}

/** SUBMITTED → APPROVED | REJECTED, only by the assigned approver. */
export async function decidePlan(
  user: SessionUser,
  id: string,
  input: { decision: "APPROVE" | "REJECT"; comment: string },
  meta: RequestMeta,
): Promise<ReviewPlanDto> {
  const status = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
  const comment = input.comment.trim() || null;
  await db.$transaction(async (tx) => {
    const moved = await tx.tourPlan.updateMany({
      where: { id, status: "SUBMITTED", approverId: user.id },
      data: { status, decidedAt: new Date() },
    });
    if (moved.count === 0) {
      // Not this user's to decide, or already decided: same answer either way.
      throw new AppError("CONFLICT", "This plan is not waiting for your decision", {
        reason: "not_pending",
      });
    }
    await tx.tourPlanEvent.create({
      data: { planId: id, actorId: user.id, type: status, comment },
    });
  });
  await audit(user, meta, {
    entity: "TourPlan",
    entityId: id,
    action: input.decision === "APPROVE" ? "tourplan.approve" : "tourplan.reject",
    before: { status: "SUBMITTED" },
    after: { status, comment },
  });
  const plan = await getPlanForReview(user, id);
  await notify({
    type: status === "APPROVED" ? "tourplan.approved" : "tourplan.rejected",
    to: [plan.owner.id],
    params: { month: plan.month, name: user.name ?? "" },
    actorId: user.id,
  });
  return plan;
}
