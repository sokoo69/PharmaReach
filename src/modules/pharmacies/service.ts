import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPORT_MAX_ROWS, skipTake } from "@/lib/pagination";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { Prisma } from "@/generated/prisma/client";
import {
  assertTerritoryInScope,
  getTerritoryScope,
  inScope,
  listScopeTerritories,
  territoryWhere,
  type TerritoryScope,
} from "@/modules/assignments/scope";
import type {
  PharmacyData,
  PharmacyDto,
  PharmacyListQuery,
  PharmacyOptions,
  PharmacyStatus,
} from "./schema";

const select = {
  id: true,
  name: true,
  ownerName: true,
  phone: true,
  address: true,
  lat: true,
  lng: true,
  creditLimit: true,
  dueAmount: true,
  status: true,
  territory: { select: { id: true, code: true, name: true } },
} as const;
type Row = Prisma.PharmacyGetPayload<{ select: typeof select }>;

const toDto = (r: Row): PharmacyDto => ({
  ...r,
  creditLimit: r.creditLimit.toFixed(2),
  dueAmount: r.dueAmount.toFixed(2),
});

const EXPORT_LIMIT = EXPORT_MAX_ROWS;

function listWhere(
  scope: TerritoryScope,
  query: Partial<PharmacyListQuery>,
): Prisma.PharmacyWhereInput {
  // A territory filter outside the scope matches nothing.
  const territory = query.territoryId
    ? { territoryId: inScope(scope, query.territoryId) ? query.territoryId : "__none__" }
    : territoryWhere(scope);
  return {
    deletedAt: null,
    ...territory,
    ...(query.status && { status: query.status }),
    // Column-to-column compare in SQL (Prisma field reference).
    ...(query.overLimit && { dueAmount: { gt: db.pharmacy.fields.creditLimit } }),
    ...(query.q && {
      OR: [
        { name: { contains: query.q, mode: "insensitive" } },
        { ownerName: { contains: query.q, mode: "insensitive" } },
        { address: { contains: query.q, mode: "insensitive" } },
        { phone: { contains: query.q.replace(/^0/, "") } },
      ],
    }),
  };
}

export async function listPharmacies(
  user: SessionUser,
  query: PharmacyListQuery,
): Promise<{ items: PharmacyDto[]; total: number }> {
  const where = listWhere(await getTerritoryScope(user), query);
  const [rows, total] = await Promise.all([
    db.pharmacy.findMany({ where, select, orderBy: { name: "asc" }, ...skipTake(query) }),
    db.pharmacy.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/** How many pharmacies an export with these filters would contain. */
export async function countPharmacies(
  user: SessionUser,
  query: Partial<PharmacyListQuery>,
): Promise<number> {
  return db.pharmacy.count({ where: listWhere(await getTerritoryScope(user), query) });
}

export async function exportPharmacies(
  user: SessionUser,
  query: Partial<PharmacyListQuery>,
): Promise<PharmacyDto[]> {
  const where = listWhere(await getTerritoryScope(user), query);
  const rows = await db.pharmacy.findMany({
    where,
    select,
    orderBy: { name: "asc" },
    take: EXPORT_LIMIT,
  });
  return rows.map(toDto);
}

/** Out-of-scope pharmacies are reported as not found, so their existence does not leak. */
async function findPharmacy(scope: TerritoryScope, id: string): Promise<PharmacyDto> {
  const row = await db.pharmacy.findFirst({
    where: { id, deletedAt: null, ...territoryWhere(scope) },
    select,
  });
  if (!row) throw new AppError("NOT_FOUND", "Pharmacy not found");
  return toDto(row);
}

export async function getPharmacy(user: SessionUser, id: string): Promise<PharmacyDto> {
  return findPharmacy(await getTerritoryScope(user), id);
}

async function assertTerritory(scope: TerritoryScope, territoryId: string): Promise<void> {
  const node = await db.orgNode.findFirst({
    where: { id: territoryId, deletedAt: null, type: "TERRITORY" },
    select: { id: true },
  });
  if (!node) throw new AppError("VALIDATION", "Choose a territory", { field: "territoryId" });
  assertTerritoryInScope(scope, territoryId);
}

/**
 * Credit terms: without pharmacy:credit the values must stay as they are (defaults on create).
 * Returns the values to store.
 */
function creditTerms(
  actor: SessionUser,
  data: PharmacyData,
  current: { creditLimit: string; status: PharmacyStatus },
): { creditLimit: string; status: PharmacyStatus } {
  const next = {
    creditLimit: data.creditLimit ?? current.creditLimit,
    status: data.status ?? current.status,
  };
  const changed =
    !new Prisma.Decimal(next.creditLimit).equals(current.creditLimit) ||
    next.status !== current.status;
  if (changed && !can(actor, PERMS.pharmacy.credit)) {
    throw new AppError("FORBIDDEN", "You cannot change credit limit or status", {
      reason: "credit_forbidden",
    });
  }
  return next;
}

const columns = (data: PharmacyData, terms: { creditLimit: string; status: PharmacyStatus }) => ({
  name: data.name,
  ownerName: data.ownerName,
  phone: data.phone,
  address: data.address,
  lat: data.lat,
  lng: data.lng,
  territoryId: data.territoryId,
  creditLimit: new Prisma.Decimal(terms.creditLimit),
  status: terms.status,
});

/** Prisma data for a new pharmacy (defaults: limit 0, ACTIVE). Shared with CSV import. */
export const pharmacyCreateData = (data: PharmacyData) =>
  columns(data, { creditLimit: data.creditLimit ?? "0", status: data.status ?? "ACTIVE" });

const snapshot = (p: PharmacyDto) => ({ ...p, id: undefined, territory: p.territory.code });

const auditPharmacy = (
  actor: SessionUser,
  meta: RequestMeta,
  action: string,
  id: string,
  before?: PharmacyDto,
  after?: PharmacyDto,
) =>
  audit(actor, meta, {
    entity: "Pharmacy",
    entityId: id,
    action,
    before: before && snapshot(before),
    after: after && snapshot(after),
  });

export async function createPharmacy(
  actor: SessionUser,
  data: PharmacyData,
  meta: RequestMeta,
): Promise<PharmacyDto> {
  const scope = await getTerritoryScope(actor);
  await assertTerritory(scope, data.territoryId);
  const terms = creditTerms(actor, data, { creditLimit: "0", status: "ACTIVE" });
  const created = toDto(await db.pharmacy.create({ data: columns(data, terms), select }));
  await auditPharmacy(actor, meta, "pharmacy.create", created.id, undefined, created);
  return created;
}

/** The pharmacy must be in scope now, and the (possibly new) territory too. */
export async function updatePharmacy(
  actor: SessionUser,
  id: string,
  data: PharmacyData,
  meta: RequestMeta,
): Promise<PharmacyDto> {
  const scope = await getTerritoryScope(actor);
  const before = await findPharmacy(scope, id);
  if (data.territoryId !== before.territory.id) await assertTerritory(scope, data.territoryId);
  const terms = creditTerms(actor, data, before);
  const after = toDto(
    await db.pharmacy.update({ where: { id }, data: columns(data, terms), select }),
  );
  await auditPharmacy(actor, meta, "pharmacy.update", id, before, after);
  return after;
}

/** Soft delete (master data). Blocked while the pharmacy still owes money. */
export async function deletePharmacy(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await findPharmacy(await getTerritoryScope(actor), id);
  if (new Prisma.Decimal(before.dueAmount).greaterThan(0)) {
    throw new AppError("CONFLICT", "This pharmacy still has dues", { reason: "has_dues" });
  }
  await db.pharmacy.update({ where: { id }, data: { deletedAt: new Date() } });
  await auditPharmacy(actor, meta, "pharmacy.delete", id, before);
}

export async function getPharmacyOptions(user: SessionUser): Promise<PharmacyOptions> {
  return { territories: await listScopeTerritories(await getTerritoryScope(user)) };
}

/** Org units with active pharmacies cannot be deleted. */
export async function countPharmaciesInTerritory(territoryId: string): Promise<number> {
  return db.pharmacy.count({ where: { territoryId, deletedAt: null } });
}
