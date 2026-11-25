import { dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTerritoryAt } from "@/modules/assignments/service";

type TreeNode = { id: string; parentId: string | null };
type ManagerSeat = { nodeId: string; managerId: string; startDate: string };

/**
 * Approval chain: from the owner's unit go up the org tree; the first ancestor with an active
 * manager (other than the owner) approves. MPO (territory) → Area Manager; Area Manager → Regional
 * Manager. A vacant level escalates to the next one up. Ties: longest-serving manager, then id.
 * Pure, so it is unit-tested (approver.test.ts).
 */
export function resolveApprover(input: {
  nodes: readonly TreeNode[];
  ownerNodeId: string;
  ownerId: string;
  managers: readonly ManagerSeat[];
}): { managerId: string; nodeId: string } | null {
  const byId = new Map(input.nodes.map((n) => [n.id, n]));
  const seen = new Set<string>();
  let current = byId.get(input.ownerNodeId)?.parentId ?? null;
  while (current && !seen.has(current)) {
    seen.add(current);
    const candidates = input.managers
      .filter((m) => m.nodeId === current && m.managerId !== input.ownerId)
      .sort(
        (a, b) => a.startDate.localeCompare(b.startDate) || a.managerId.localeCompare(b.managerId),
      );
    if (candidates.length) return { managerId: candidates[0].managerId, nodeId: current };
    current = byId.get(current)?.parentId ?? null;
  }
  return null;
}

/** The unit a person works from today: their territory (MPO) or the unit they manage. */
async function ownerUnit(ownerId: string, now: Date): Promise<string | null> {
  const territory = await getTerritoryAt(ownerId, now);
  if (territory) return territory.id;
  const today = dayToDate(dhakaDate(now));
  const managed = await db.managerAssignment.findFirst({
    where: {
      managerId: ownerId,
      startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gt: today } }],
    },
    select: { nodeId: true },
    orderBy: { startDate: "desc" },
  });
  return managed?.nodeId ?? null;
}

/** Approver for a plan submitted now, or a VALIDATION error the UI explains. */
export async function findApprover(ownerId: string, now = new Date()): Promise<string> {
  const unit = await ownerUnit(ownerId, now);
  if (!unit) {
    throw new AppError("VALIDATION", "You are not assigned to a territory or unit", {
      reason: "no_unit",
    });
  }
  const today = dayToDate(dhakaDate(now));
  const [nodes, seats] = await Promise.all([
    db.orgNode.findMany({ where: { deletedAt: null }, select: { id: true, parentId: true } }),
    db.managerAssignment.findMany({
      where: {
        startDate: { lte: today },
        OR: [{ endDate: null }, { endDate: { gt: today } }],
        manager: { status: "ACTIVE", deletedAt: null },
      },
      select: { nodeId: true, managerId: true, startDate: true },
    }),
  ]);
  const hit = resolveApprover({
    nodes,
    ownerNodeId: unit,
    ownerId,
    managers: seats.map((s) => ({ ...s, startDate: s.startDate.toISOString().slice(0, 10) })),
  });
  if (!hit) {
    throw new AppError("VALIDATION", "No manager above you is assigned to approve this plan", {
      reason: "no_approver",
    });
  }
  return hit.managerId;
}
