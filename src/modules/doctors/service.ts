import { randomUUID } from "node:crypto";
import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPORT_MAX_ROWS, skipTake } from "@/lib/pagination";
import type { Prisma } from "@/generated/prisma/client";
import {
  assertTerritoryInScope,
  getTerritoryScope,
  inScope,
  listScopeTerritories,
  territoryWhere,
  type TerritoryScope,
} from "@/modules/assignments/scope";
import {
  chamberSchema,
  type Chamber,
  type DoctorData,
  type DoctorDto,
  type DoctorListQuery,
  type DoctorOptions,
} from "./schema";

const select = {
  id: true,
  name: true,
  specialty: true,
  degree: true,
  doctorClass: true,
  birthday: true,
  anniversary: true,
  chambers: true,
  territory: { select: { id: true, code: true, name: true } },
} as const;
type Row = Prisma.DoctorGetPayload<{ select: typeof select }>;

/** Stored JSON is ours, but never trust it blindly: a bad row reads as "no chambers". */
const storedChambers = z.array(chamberSchema.extend({ id: z.string() })).catch([]);

const toDto = (r: Row): DoctorDto => ({
  id: r.id,
  name: r.name,
  specialty: r.specialty,
  degree: r.degree,
  doctorClass: r.doctorClass,
  birthday: r.birthday ? dateToDay(r.birthday) : null,
  anniversary: r.anniversary ? dateToDay(r.anniversary) : null,
  territory: r.territory,
  chambers: storedChambers.parse(r.chambers),
});

/** Keeps ids of chambers that already exist on this doctor; everything else gets a new id. */
function withChamberIds(input: DoctorData["chambers"], existing: Chamber[] = []): Chamber[] {
  const known = new Set(existing.map((c) => c.id));
  return input.map((c) => ({ ...c, id: c.id && known.has(c.id) ? c.id : randomUUID() }));
}

const EXPORT_LIMIT = EXPORT_MAX_ROWS;

function listWhere(
  scope: TerritoryScope,
  query: Partial<DoctorListQuery>,
): Prisma.DoctorWhereInput {
  // A territory filter outside the scope simply matches nothing.
  const territory =
    query.territoryId && inScope(scope, query.territoryId)
      ? { territoryId: query.territoryId }
      : query.territoryId
        ? { territoryId: "__none__" }
        : territoryWhere(scope);
  return {
    deletedAt: null,
    ...territory,
    ...(query.doctorClass && { doctorClass: query.doctorClass }),
    ...(query.specialty && { specialty: { equals: query.specialty, mode: "insensitive" } }),
    ...(query.q && {
      OR: [
        { name: { contains: query.q, mode: "insensitive" } },
        { specialty: { contains: query.q, mode: "insensitive" } },
        { degree: { contains: query.q, mode: "insensitive" } },
      ],
    }),
  };
}

export async function listDoctors(
  user: SessionUser,
  query: DoctorListQuery,
): Promise<{ items: DoctorDto[]; total: number }> {
  const where = listWhere(await getTerritoryScope(user), query);
  const [rows, total] = await Promise.all([
    db.doctor.findMany({ where, select, orderBy: { name: "asc" }, ...skipTake(query) }),
    db.doctor.count({ where }),
  ]);
  return { items: rows.map(toDto), total };
}

/** How many doctors an export with these filters would contain. */
export async function countDoctors(
  user: SessionUser,
  query: Partial<DoctorListQuery>,
): Promise<number> {
  return db.doctor.count({ where: listWhere(await getTerritoryScope(user), query) });
}

export async function exportDoctors(
  user: SessionUser,
  query: Partial<DoctorListQuery>,
): Promise<DoctorDto[]> {
  const where = listWhere(await getTerritoryScope(user), query);
  const rows = await db.doctor.findMany({
    where,
    select,
    orderBy: { name: "asc" },
    take: EXPORT_LIMIT,
  });
  return rows.map(toDto);
}

/** Out-of-scope doctors are reported as not found, so their existence does not leak. */
async function findDoctor(scope: TerritoryScope, id: string): Promise<DoctorDto> {
  const row = await db.doctor.findFirst({
    where: { id, deletedAt: null, ...territoryWhere(scope) },
    select,
  });
  if (!row) throw new AppError("NOT_FOUND", "Doctor not found");
  return toDto(row);
}

export async function getDoctor(user: SessionUser, id: string): Promise<DoctorDto> {
  return findDoctor(await getTerritoryScope(user), id);
}

async function assertTerritory(scope: TerritoryScope, territoryId: string): Promise<void> {
  const node = await db.orgNode.findFirst({
    where: { id: territoryId, deletedAt: null, type: "TERRITORY" },
    select: { id: true },
  });
  if (!node) throw new AppError("VALIDATION", "Choose a territory", { field: "territoryId" });
  assertTerritoryInScope(scope, territoryId);
}

const columns = (data: DoctorData, chambers: Chamber[]) => ({
  name: data.name,
  specialty: data.specialty,
  degree: data.degree,
  doctorClass: data.doctorClass,
  birthday: data.birthday ? dayToDate(data.birthday) : null,
  anniversary: data.anniversary ? dayToDate(data.anniversary) : null,
  territoryId: data.territoryId,
  chambers,
});

/** Prisma data for a new doctor; chamber ids are generated. Shared with CSV import. */
export const doctorCreateData = (data: DoctorData) => columns(data, withChamberIds(data.chambers));

const snapshot = (d: DoctorDto) => ({
  name: d.name,
  specialty: d.specialty,
  degree: d.degree,
  doctorClass: d.doctorClass,
  birthday: d.birthday,
  anniversary: d.anniversary,
  territory: d.territory.code,
  chambers: d.chambers,
});

const auditDoctor = (
  actor: SessionUser,
  meta: RequestMeta,
  action: string,
  id: string,
  before?: DoctorDto,
  after?: DoctorDto,
) =>
  audit(actor, meta, {
    entity: "Doctor",
    entityId: id,
    action,
    before: before && snapshot(before),
    after: after && snapshot(after),
  });

export async function createDoctor(
  actor: SessionUser,
  data: DoctorData,
  meta: RequestMeta,
): Promise<DoctorDto> {
  const scope = await getTerritoryScope(actor);
  await assertTerritory(scope, data.territoryId);
  const row = await db.doctor.create({
    data: columns(data, withChamberIds(data.chambers)),
    select,
  });
  const created = toDto(row);
  await auditDoctor(actor, meta, "doctor.create", created.id, undefined, created);
  return created;
}

/** The doctor must be in scope now, and the (possibly new) territory too. */
export async function updateDoctor(
  actor: SessionUser,
  id: string,
  data: DoctorData,
  meta: RequestMeta,
): Promise<DoctorDto> {
  const scope = await getTerritoryScope(actor);
  const before = await findDoctor(scope, id);
  if (data.territoryId !== before.territory.id) await assertTerritory(scope, data.territoryId);
  const row = await db.doctor.update({
    where: { id },
    data: columns(data, withChamberIds(data.chambers, before.chambers)),
    select,
  });
  const after = toDto(row);
  await auditDoctor(actor, meta, "doctor.update", id, before, after);
  return after;
}

/** Soft delete (master data): visit history keeps pointing at the doctor. */
export async function deleteDoctor(
  actor: SessionUser,
  id: string,
  meta: RequestMeta,
): Promise<void> {
  const before = await findDoctor(await getTerritoryScope(actor), id);
  await db.doctor.update({ where: { id }, data: { deletedAt: new Date() } });
  await auditDoctor(actor, meta, "doctor.delete", id, before);
}

export async function getDoctorOptions(user: SessionUser): Promise<DoctorOptions> {
  const scope = await getTerritoryScope(user);
  const [territories, specialties] = await Promise.all([
    listScopeTerritories(scope),
    db.doctor.groupBy({
      by: ["specialty"],
      where: { deletedAt: null, ...territoryWhere(scope) },
      orderBy: { specialty: "asc" },
    }),
  ]);
  return { territories, specialties: specialties.map((s) => s.specialty) };
}

/** Org units with active doctors cannot be deleted. */
export async function countDoctorsInTerritory(territoryId: string): Promise<number> {
  return db.doctor.count({ where: { territoryId, deletedAt: null } });
}
