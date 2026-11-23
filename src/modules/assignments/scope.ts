import { dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { PERMS } from "@/lib/permissions";
import { can, type PermissionHolder } from "@/lib/rbac";
import type { OrgNodeType } from "@/modules/org/schema";

/**
 * Which territories' data a user may see (CLAUDE.md rule 4, docs/ARCHITECTURE.md row scope):
 * - org:national → every territory;
 * - otherwise the territory they are assigned to today (MPO) plus every territory under the unit
 *   they manage today (managers). No assignment → nothing (deny by default).
 */
export type TerritoryScope = { all: true } | { all: false; territoryIds: string[] };

type TreeNode = { id: string; parentId: string | null; type: OrgNodeType };

/** TERRITORY ids at or below the given roots. Pure, so it is unit-tested. */
export function territoriesUnder(nodes: readonly TreeNode[], rootIds: readonly string[]): string[] {
  const children = new Map<string, TreeNode[]>();
  for (const n of nodes) {
    if (n.parentId) children.set(n.parentId, [...(children.get(n.parentId) ?? []), n]);
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const out = new Set<string>();
  const stack = rootIds.map((id) => byId.get(id)).filter((n): n is TreeNode => Boolean(n));
  const seen = new Set<string>();
  while (stack.length) {
    const node = stack.pop()!;
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    if (node.type === "TERRITORY") out.add(node.id);
    stack.push(...(children.get(node.id) ?? []));
  }
  return [...out];
}

export async function getTerritoryScope(
  user: PermissionHolder & { id: string },
): Promise<TerritoryScope> {
  if (can(user, PERMS.org.national)) return { all: true };

  const today = dayToDate(dhakaDate(new Date()));
  const active = { startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gt: today } }] };
  const [own, managed] = await Promise.all([
    db.territoryAssignment.findMany({
      where: { userId: user.id, ...active },
      select: { territoryId: true },
    }),
    db.managerAssignment.findMany({
      where: { managerId: user.id, ...active },
      select: { nodeId: true },
    }),
  ]);

  const ids = new Set(own.map((a) => a.territoryId));
  if (managed.length) {
    const nodes = await db.orgNode.findMany({
      where: { deletedAt: null },
      select: { id: true, parentId: true, type: true },
    });
    for (const id of territoriesUnder(
      nodes,
      managed.map((m) => m.nodeId),
    ))
      ids.add(id);
  }
  return { all: false, territoryIds: [...ids] };
}

/** Prisma where fragment limiting rows with a territoryId column to the scope. */
export function territoryWhere(scope: TerritoryScope): { territoryId?: { in: string[] } } {
  return scope.all ? {} : { territoryId: { in: scope.territoryIds } };
}

export function inScope(scope: TerritoryScope, territoryId: string): boolean {
  return scope.all || scope.territoryIds.includes(territoryId);
}

/** For writes: the target territory must be visible to the actor. */
export function assertTerritoryInScope(scope: TerritoryScope, territoryId: string): void {
  if (!inScope(scope, territoryId)) {
    throw new AppError("FORBIDDEN", "This territory is outside your area", {
      field: "territoryId",
      reason: "out_of_scope",
    });
  }
}

/** TERRITORY units inside the scope, for pickers and filters. */
export async function listScopeTerritories(
  scope: TerritoryScope,
): Promise<{ id: string; code: string; name: string }[]> {
  return db.orgNode.findMany({
    where: {
      type: "TERRITORY",
      deletedAt: null,
      ...(scope.all ? {} : { id: { in: scope.territoryIds } }),
    },
    select: { id: true, code: true, name: true },
    orderBy: { code: "asc" },
  });
}
