import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { skipTake } from "@/lib/pagination";
import type { Prisma } from "@/generated/prisma/client";
import { dcrVisibleWhere } from "@/modules/dcr/query";
import { dcrFlagsSchema } from "@/modules/dcr/schema";
import { notify } from "@/modules/notifications/notify";
import { HIGH_FROM, levelOf } from "./rules";
import { signalsSchema, type RiskListQuery, type VisitRiskDto } from "./schema";
import type { z } from "zod";
import type { riskReviewSchema } from "./schema";

const select = {
  id: true,
  score: true,
  signals: true,
  status: true,
  reviewedAt: true,
  reviewNote: true,
  reviewedBy: { select: { name: true } },
  dcr: {
    select: {
      id: true,
      checkInAt: true,
      valid: true,
      photoUrl: true,
      flags: true,
      mpo: { select: { id: true, name: true } },
      doctor: { select: { name: true, territory: { select: { code: true } } } },
      pharmacy: { select: { name: true, territory: { select: { code: true } } } },
    },
  },
} satisfies Prisma.VisitRiskSelect;
type Row = Prisma.VisitRiskGetPayload<{ select: typeof select }>;

function toDto(r: Row): VisitRiskDto {
  const target = r.dcr.doctor ?? r.dcr.pharmacy;
  return {
    id: r.id,
    score: r.score,
    level: levelOf(r.score),
    status: r.status,
    signals: signalsSchema.parse(r.signals),
    visit: {
      id: r.dcr.id,
      checkInAt: r.dcr.checkInAt.toISOString(),
      valid: r.dcr.valid,
      hasPhoto: r.dcr.photoUrl !== null,
      mpo: r.dcr.mpo,
      target: {
        kind: r.dcr.doctor ? "DOCTOR" : "PHARMACY",
        name: target?.name ?? "",
        territoryCode: target?.territory.code ?? "",
      },
    },
    reviewed: r.reviewedAt
      ? { at: r.reviewedAt.toISOString(), by: r.reviewedBy?.name ?? "", note: r.reviewNote }
      : null,
  };
}

/** Flags on visits in the viewer's scope, never on the viewer's own visits. */
async function visibleWhere(viewer: SessionUser): Promise<Prisma.VisitRiskWhereInput> {
  return { dcr: { AND: [await dcrVisibleWhere(viewer), { mpoId: { not: viewer.id } }] } };
}

export async function listVisitRisks(
  viewer: SessionUser,
  q: RiskListQuery,
): Promise<{ items: VisitRiskDto[]; total: number }> {
  const and: Prisma.VisitRiskWhereInput[] = [await visibleWhere(viewer)];
  if (q.status) and.push({ status: q.status });
  if (q.level) and.push({ score: q.level === "HIGH" ? { gte: HIGH_FROM } : { lt: HIGH_FROM } });
  if (q.dcrId) and.push({ dcrId: q.dcrId });
  if (q.userId) and.push({ dcr: { mpoId: q.userId } });
  if (q.from) and.push({ dcr: { checkInAt: { gte: dhakaDayStart(q.from) } } });
  if (q.to) and.push({ dcr: { checkInAt: { lt: dhakaDayEnd(q.to) } } });
  const where = { AND: and };
  const [rows, total] = await Promise.all([
    db.visitRisk.findMany({
      where,
      select,
      // To decide: the most suspicious first. Decided: the latest decision first.
      orderBy:
        q.status === "GENUINE" || q.status === "FAKE"
          ? [{ reviewedAt: "desc" }, { id: "asc" }]
          : [{ score: "desc" }, { dcr: { checkInAt: "desc" } }, { id: "asc" }],
      ...skipTake(q),
    }),
    db.visitRisk.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/**
 * A manager's decision; it can be changed later. FAKE makes the visit invalid, so it no longer
 * counts in calls, reports or expenses worked out from now on (claims already sent keep their
 * figures; attendance is the first check-in and stays). GENUINE gives the visit back its own check-in result: being real does not make a
 * visit outside the radius valid.
 */
export async function reviewVisit(
  user: SessionUser,
  id: string,
  input: z.output<typeof riskReviewSchema>,
  meta: RequestMeta,
): Promise<VisitRiskDto> {
  const row = await db.visitRisk.findFirst({
    where: { AND: [await visibleWhere(user), { id }] },
    select,
  });
  if (!row) throw new AppError("NOT_FOUND", "Flagged visit not found");
  const { outcome } = input;
  const valid =
    outcome === "GENUINE" && dcrFlagsSchema.parse(row.dcr.flags).checkIn.reasons.length === 0;
  await db.$transaction(async (tx) => {
    const moved = await tx.visitRisk.updateMany({
      where: { id, status: row.status },
      data: {
        status: outcome,
        reviewedById: user.id,
        reviewedAt: new Date(),
        reviewNote: input.note || null,
      },
    });
    if (!moved.count) {
      throw new AppError("CONFLICT", "Someone else has just decided on this visit", {
        reason: "changed",
      });
    }
    await tx.dcr.update({ where: { id: row.dcr.id }, data: { valid } });
  });
  await audit(user, meta, {
    entity: "VisitRisk",
    entityId: id,
    action: "visit_risk.review",
    before: { status: row.status, valid: row.dcr.valid },
    after: { status: outcome, valid, note: input.note || null, score: row.score },
  });
  // The MPO hears when a visit is struck off, and when that is taken back.
  const type =
    outcome === "FAKE" && row.status !== "FAKE"
      ? "visit.fake"
      : outcome === "GENUINE" && row.status === "FAKE"
        ? "visit.cleared"
        : null;
  if (type) {
    const target = row.dcr.doctor ?? row.dcr.pharmacy;
    await notify({
      type,
      to: [row.dcr.mpo.id],
      params: { place: target?.name ?? "", day: dhakaDate(row.dcr.checkInAt), note: input.note },
      actorId: user.id,
    });
  }
  return toDto(await db.visitRisk.findFirstOrThrow({ where: { id }, select }));
}
