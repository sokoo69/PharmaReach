import { z } from "zod";
import type { SessionUser } from "@/lib/api";
import { dateToDay, dhakaDate, dhakaDayStart, dhakaDayEnd } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { EXPORT_MAX_ROWS, skipTake } from "@/lib/pagination";
import type { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import { chamberSchema } from "@/modules/doctors/schema";
import { assertCanViewPerson } from "@/modules/plan-deviation/service";
import {
  dcrFlagsSchema,
  type DailyReport,
  type DcrDetail,
  type DcrListItem,
  type DcrListQuery,
} from "./schema";

const chambersOf = z.array(chamberSchema.extend({ id: z.string() })).catch([]);

/**
 * Who sees a DCR: its MPO, and anyone whose territory scope covers the visited doctor/pharmacy
 * (managers above; org:national sees all). Everything else reads as NOT_FOUND.
 */
export async function dcrVisibleWhere(viewer: SessionUser): Promise<Prisma.DcrWhereInput> {
  const scope = await getTerritoryScope(viewer);
  if (scope.all) return {};
  const inScope = { territoryId: { in: scope.territoryIds } };
  return { OR: [{ mpoId: viewer.id }, { doctor: inScope }, { pharmacy: inScope }] };
}

const detailSelect = {
  id: true,
  clientUuid: true,
  mpoId: true,
  doctorId: true,
  pharmacyId: true,
  chamberId: true,
  planItemId: true,
  checkInAt: true,
  checkInLat: true,
  checkInLng: true,
  checkInAccuracyM: true,
  checkOutAt: true,
  checkOutLat: true,
  checkOutLng: true,
  checkOutAccuracyM: true,
  valid: true,
  distanceM: true,
  checkOutDistanceM: true,
  flags: true,
  notes: true,
  photoUrl: true,
  photoAt: true,
  mpo: { select: { id: true, name: true } },
  planItem: { select: { id: true, date: true } },
  doctor: {
    select: {
      name: true,
      chambers: true,
      doctorClass: true,
      specialty: true,
      territory: { select: { code: true } },
    },
  },
  pharmacy: { select: { name: true, address: true, territory: { select: { code: true } } } },
  products: {
    select: {
      productId: true,
      detailed: true,
      response: true,
      feedback: true,
      product: { select: { code: true, name: true } },
    },
    orderBy: { createdAt: "asc" },
  },
  samples: {
    select: {
      batchId: true,
      qty: true,
      batch: { select: { batchNo: true, product: { select: { id: true, name: true } } } },
    },
  },
  sampleLedger: {
    where: { type: "ISSUE" },
    select: {
      batchId: true,
      qty: true,
      batch: { select: { batchNo: true, product: { select: { id: true, name: true } } } },
    },
  },
} satisfies Prisma.DcrSelect;
type DetailRow = Prisma.DcrGetPayload<{ select: typeof detailSelect }>;

function toDetail(r: DetailRow, viewer: SessionUser): DcrDetail {
  const flags = dcrFlagsSchema.parse(r.flags);
  const chamber = r.doctor
    ? chambersOf.parse(r.doctor.chambers).find((c) => c.id === r.chamberId)
    : undefined;
  return {
    id: r.id,
    clientUuid: r.clientUuid,
    mpo: r.mpo,
    target: r.doctor
      ? {
          kind: "DOCTOR",
          id: r.doctorId!,
          name: r.doctor.name,
          place: chamber?.name ?? "",
          territoryCode: r.doctor.territory.code,
          doctorClass: r.doctor.doctorClass,
          specialty: r.doctor.specialty,
        }
      : {
          kind: "PHARMACY",
          id: r.pharmacyId!,
          name: r.pharmacy?.name ?? "",
          place: r.pharmacy?.address ?? "",
          territoryCode: r.pharmacy?.territory.code ?? "",
          doctorClass: null,
          specialty: null,
        },
    planItemId: r.planItemId,
    plan: r.planItem ? { itemId: r.planItem.id, date: dateToDay(r.planItem.date) } : null,
    checkInAt: r.checkInAt.toISOString(),
    checkOutAt: r.checkOutAt?.toISOString() ?? null,
    durationMin: r.checkOutAt
      ? Math.round((r.checkOutAt.getTime() - r.checkInAt.getTime()) / 60000)
      : null,
    valid: r.valid,
    distanceM: r.distanceM,
    checkOutDistanceM: r.checkOutDistanceM,
    flags,
    rules: flags.checkIn.rules,
    checkIn: { lat: r.checkInLat, lng: r.checkInLng, accuracyM: r.checkInAccuracyM },
    checkOut:
      r.checkOutLat !== null && r.checkOutLng !== null
        ? { lat: r.checkOutLat, lng: r.checkOutLng, accuracyM: r.checkOutAccuracyM }
        : null,
    products: r.products.map((p) => ({
      productId: p.productId,
      code: p.product.code,
      name: p.product.name,
      detailed: p.detailed,
      response: p.response,
      feedback: p.feedback,
    })),
    // After check-out: what the ledger issued. Before: the draft.
    samples: r.checkOutAt
      ? r.sampleLedger.map((l) => ({
          batchId: l.batchId,
          batchNo: l.batch.batchNo,
          product: l.batch.product,
          qty: -l.qty,
          issued: true,
        }))
      : r.samples.map((d) => ({
          batchId: d.batchId,
          batchNo: d.batch.batchNo,
          product: d.batch.product,
          qty: d.qty,
          issued: false,
        })),
    notes: r.notes,
    photo: r.photoUrl && r.photoAt ? { at: r.photoAt.toISOString() } : null,
    editable: r.mpoId === viewer.id && !r.checkOutAt,
  };
}

export async function getDcr(viewer: SessionUser, id: string): Promise<DcrDetail> {
  const row = await db.dcr.findFirst({
    where: { AND: [{ id }, await dcrVisibleWhere(viewer)] },
    select: detailSelect,
  });
  if (!row) throw new AppError("NOT_FOUND", "Visit not found");
  return toDetail(row, viewer);
}

/** Storage key of a visible DCR's photo, or NOT_FOUND. */
export async function getDcrPhotoKey(viewer: SessionUser, id: string): Promise<string> {
  const row = await db.dcr.findFirst({
    where: { AND: [{ id }, await dcrVisibleWhere(viewer)] },
    select: { photoUrl: true },
  });
  if (!row?.photoUrl) throw new AppError("NOT_FOUND", "No photo");
  return row.photoUrl;
}

async function listWhere(
  viewer: SessionUser,
  q: Partial<DcrListQuery>,
): Promise<Prisma.DcrWhereInput> {
  const today = dhakaDate(new Date());
  const from = q.from ?? today;
  const to = q.to ?? from;
  const and: Prisma.DcrWhereInput[] = [
    await dcrVisibleWhere(viewer),
    { checkInAt: { gte: dhakaDayStart(from), lt: dhakaDayEnd(to) } },
  ];
  if (q.userId) and.push({ mpoId: q.userId });
  if (q.kind)
    and.push(q.kind === "DOCTOR" ? { doctorId: { not: null } } : { pharmacyId: { not: null } });
  if (q.valid !== undefined) and.push({ valid: q.valid });
  if (q.planned !== undefined) and.push({ planItemId: q.planned ? { not: null } : null });
  if (q.q) {
    const name = { contains: q.q, mode: "insensitive" as const };
    and.push({ OR: [{ doctor: { name } }, { pharmacy: { name } }, { mpo: { name } }] });
  }
  return { AND: and };
}

const listSelect = {
  id: true,
  checkInAt: true,
  checkOutAt: true,
  valid: true,
  planItemId: true,
  photoUrl: true,
  flags: true,
  mpo: { select: { name: true } },
  doctor: { select: { name: true, territory: { select: { code: true } } } },
  pharmacy: { select: { name: true, territory: { select: { code: true } } } },
  _count: { select: { products: true } },
} satisfies Prisma.DcrSelect;
type ListRow = Prisma.DcrGetPayload<{ select: typeof listSelect }>;

function toItem(r: ListRow): DcrListItem {
  const f = dcrFlagsSchema.parse(r.flags);
  const target = r.doctor ?? r.pharmacy;
  return {
    id: r.id,
    checkInAt: r.checkInAt.toISOString(),
    checkOutAt: r.checkOutAt?.toISOString() ?? null,
    mpo: r.mpo.name,
    target: {
      kind: r.doctor ? "DOCTOR" : "PHARMACY",
      name: target?.name ?? "",
      territoryCode: target?.territory.code ?? "",
    },
    valid: r.valid,
    planned: r.planItemId !== null,
    productCount: r._count.products,
    hasPhoto: r.photoUrl !== null,
    flagged: Boolean(
      f.checkIn.zeroAccuracy ||
      f.checkIn.repeatedCoordsOf ||
      f.checkOut?.zeroAccuracy ||
      f.checkOut?.repeatedCoordsOf ||
      f.checkOut?.sameAsCheckIn,
    ),
  };
}

export async function listDcrs(
  viewer: SessionUser,
  q: DcrListQuery,
): Promise<{ items: DcrListItem[]; total: number }> {
  const where = await listWhere(viewer, q);
  const [rows, total] = await Promise.all([
    db.dcr.findMany({ where, select: listSelect, orderBy: { checkInAt: "desc" }, ...skipTake(q) }),
    db.dcr.count({ where }),
  ]);
  return { items: rows.map(toItem), total };
}

export async function countDcrs(viewer: SessionUser, q: Partial<DcrListQuery>): Promise<number> {
  return db.dcr.count({ where: await listWhere(viewer, q) });
}

export async function exportDcrs(
  viewer: SessionUser,
  q: Partial<DcrListQuery>,
): Promise<DcrListItem[]> {
  const rows = await db.dcr.findMany({
    where: await listWhere(viewer, q),
    select: listSelect,
    orderBy: { checkInAt: "asc" },
    take: EXPORT_MAX_ROWS,
  });
  return rows.map(toItem);
}

/** Everything one person did on one Dhaka day, compiled. */
export async function getDailyReport(
  viewer: SessionUser,
  personId: string,
  date: string,
): Promise<DailyReport> {
  await assertCanViewPerson(viewer, personId);
  const person = await db.user.findFirst({
    where: { id: personId },
    select: { id: true, name: true },
  });
  if (!person) throw new AppError("NOT_FOUND", "Not found");
  const [rows, plannedForDay] = await Promise.all([
    db.dcr.findMany({
      where: { mpoId: personId, checkInAt: { gte: dhakaDayStart(date), lt: dhakaDayEnd(date) } },
      select: detailSelect,
      orderBy: { checkInAt: "asc" },
    }),
    db.tourPlanItem.count({
      where: { date: new Date(`${date}T00:00:00.000Z`), plan: { ownerId: personId } },
    }),
  ]);
  const calls = rows.map((r) => toDetail(r, viewer));
  const outs = calls.map((c) => c.checkOutAt).filter((x): x is string => Boolean(x));
  return {
    mpo: person,
    date,
    summary: {
      calls: calls.length,
      doctorCalls: calls.filter((c) => c.target.kind === "DOCTOR").length,
      pharmacyCalls: calls.filter((c) => c.target.kind === "PHARMACY").length,
      valid: calls.filter((c) => c.valid).length,
      invalid: calls.filter((c) => !c.valid).length,
      planned: calls.filter((c) => c.plan).length,
      unplanned: calls.filter((c) => !c.plan).length,
      plannedForDay,
      productsDetailed: calls.reduce((n, c) => n + c.products.filter((p) => p.detailed).length, 0),
      firstCheckIn: calls[0]?.checkInAt ?? null,
      lastCheckOut: outs.length ? outs.sort().at(-1)! : null,
      visitMinutes: calls.reduce((n, c) => n + (c.durationMin ?? 0), 0),
    },
    calls,
  };
}
