import { db } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import { can, type PermissionHolder } from "@/lib/rbac";
import { getTerritoryScope, inScope } from "@/modules/assignments/scope";
import type { ImportType } from "./schema";
import { dedupeKey, type ImportContext } from "./validate";

export type ImportActor = PermissionHolder & { id: string; tenantId: string };

/** Fresh lookups for validateRows: territory codes (with scope), existing records, credit right. */
export async function buildImportContext(
  type: ImportType,
  actor: ImportActor,
): Promise<ImportContext> {
  const scope = await getTerritoryScope(actor);
  const nodes = await db.orgNode.findMany({
    where: { type: "TERRITORY", deletedAt: null },
    select: { id: true, code: true },
  });
  const territoryIds = nodes.map((n) => n.id);
  const existing =
    type === "DOCTOR"
      ? await db.doctor.findMany({
          where: { deletedAt: null, territoryId: { in: territoryIds } },
          select: { territoryId: true, name: true },
        })
      : await db.pharmacy.findMany({
          where: { deletedAt: null, territoryId: { in: territoryIds } },
          select: { territoryId: true, name: true },
        });
  return {
    territories: new Map(nodes.map((n) => [n.code, { id: n.id, inScope: inScope(scope, n.id) }])),
    existingKeys: new Set(existing.map((r) => dedupeKey(r.territoryId, r.name))),
    canCredit: can(actor, PERMS.pharmacy.credit),
  };
}

/** Importing needs the type's create permission. */
export const importPermission = (type: ImportType) =>
  type === "DOCTOR" ? PERMS.doctor.create : PERMS.pharmacy.create;
