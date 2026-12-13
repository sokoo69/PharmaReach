/**
 * Incentive policy approval (maker-checker). incentive:manage proposes a rule; someone with
 * incentive:approve (National Sales Manager) other than the proposer approves it, and only then
 * does it replace the rule in force. One pending proposal at a time.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/generated/prisma/client";
import type { TargetType } from "@/modules/targets/schema";
import { notify } from "@/modules/notifications/notify";
import { usersWithPermission } from "@/modules/notifications/recipients";
import { PERMS } from "@/lib/permissions";
import { getTenantId } from "@/lib/tenant-context";
import type { PolicyDto, ProposalData, ProposalDto, ProposalStatus } from "./schema";
import { getRule } from "./service";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];

const select = {
  id: true,
  basis: true,
  thresholdPct: true,
  ratePct: true,
  note: true,
  status: true,
  createdAt: true,
  decidedAt: true,
  decisionNote: true,
  proposedBy: { select: { id: true, name: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.IncentiveRuleProposalSelect;
type Row = Prisma.IncentiveRuleProposalGetPayload<{ select: typeof select }>;

const toDto = (r: Row): ProposalDto => ({
  id: r.id,
  basis: r.basis as TargetType,
  thresholdPct: r.thresholdPct.toFixed(2),
  ratePct: r.ratePct.toFixed(2),
  note: r.note,
  status: r.status as ProposalStatus,
  proposedBy: r.proposedBy,
  createdAt: r.createdAt.toISOString(),
  decidedBy: r.decidedBy?.name ?? null,
  decidedAt: r.decidedAt?.toISOString() ?? null,
  decisionNote: r.decisionNote,
});

export async function getPolicy(): Promise<PolicyDto> {
  const [active, rows] = await Promise.all([
    getRule(),
    db.incentiveRuleProposal.findMany({ select, orderBy: { createdAt: "desc" }, take: 10 }),
  ]);
  const pending = rows.find((r) => r.status === "PENDING");
  return {
    active,
    pending: pending ? toDto(pending) : null,
    history: rows.filter((r) => r.status !== "PENDING").map(toDto),
  };
}

export async function proposeRule(
  actor: SessionUser,
  data: ProposalData,
  meta: RequestMeta,
): Promise<ProposalDto> {
  let row: Row;
  try {
    row = await db.incentiveRuleProposal.create({
      data: {
        basis: data.basis,
        thresholdPct: data.thresholdPct,
        ratePct: data.ratePct,
        note: data.note,
        proposedById: actor.id,
      },
      select,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "A proposal is already waiting for approval", {
        reason: "pending_exists",
      });
    }
    throw err;
  }
  await audit(actor, meta, {
    entity: "IncentiveRuleProposal",
    entityId: row.id,
    action: "incentive.propose",
    after: { ...data },
  });
  await notify({
    type: "incentive.proposed",
    to: () => usersWithPermission(PERMS.incentive.approve),
    params: { name: actor.name ?? "" },
    actorId: actor.id,
  });
  return toDto(row);
}

async function lockPending(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "IncentiveRuleProposal" WHERE id = ${id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  const row = await tx.incentiveRuleProposal.findFirst({ where: { id }, select });
  if (!row) throw new AppError("NOT_FOUND", "Proposal not found");
  if (row.status !== "PENDING") {
    throw new AppError("CONFLICT", "This proposal was already decided", { reason: "wrong_status" });
  }
  return row;
}

/** Approve (the rule in force is replaced) or reject. Never one's own proposal. */
export async function decideProposal(
  actor: SessionUser,
  id: string,
  data: { decision: "APPROVE" | "REJECT"; note: string | null },
  meta: RequestMeta,
): Promise<PolicyDto> {
  const before = await getRule();
  const proposal = await db.$transaction(async (tx) => {
    const row = await lockPending(tx, id);
    if (row.proposedBy.id === actor.id) {
      throw new AppError("FORBIDDEN", "You cannot approve your own proposal", {
        reason: "own_proposal",
      });
    }
    const now = new Date();
    await tx.incentiveRuleProposal.update({
      where: { id },
      data: {
        status: data.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        decidedById: actor.id,
        decidedAt: now,
        decisionNote: data.note,
      },
    });
    if (data.decision === "APPROVE") {
      const rule = {
        basis: row.basis,
        thresholdPct: row.thresholdPct,
        ratePct: row.ratePct,
        updatedById: row.proposedBy.id,
        approvedById: actor.id,
        approvedAt: now,
      };
      await tx.incentiveRule.upsert({
        where: { tenantId: actor.tenantId },
        create: rule,
        update: rule,
      });
    }
    return row;
  });
  const after = {
    basis: proposal.basis,
    thresholdPct: proposal.thresholdPct.toFixed(2),
    ratePct: proposal.ratePct.toFixed(2),
  };
  await audit(actor, meta, {
    entity: "IncentiveRuleProposal",
    entityId: id,
    action: data.decision === "APPROVE" ? "incentive.approve" : "incentive.reject",
    before: before
      ? { basis: before.basis, thresholdPct: before.thresholdPct, ratePct: before.ratePct }
      : undefined,
    after: { ...after, note: data.note },
  });
  await notify({
    type: data.decision === "APPROVE" ? "incentive.approved" : "incentive.rejected",
    to: [proposal.proposedBy.id],
    params: { name: actor.name ?? "" },
    actorId: actor.id,
  });
  return getPolicy();
}

/** The proposer takes back a pending proposal. */
export async function withdrawProposal(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<PolicyDto> {
  await db.$transaction(async (tx) => {
    const row = await lockPending(tx, id);
    if (row.proposedBy.id !== actor.id) throw new AppError("NOT_FOUND", "Proposal not found");
    await tx.incentiveRuleProposal.update({ where: { id }, data: { status: "WITHDRAWN" } });
  });
  await audit(actor, meta, {
    entity: "IncentiveRuleProposal",
    entityId: id,
    action: "incentive.withdraw",
    after: { status: "WITHDRAWN" },
  });
  return getPolicy();
}
