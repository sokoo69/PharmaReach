import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import type { Prisma } from "@/generated/prisma/client";
import { getTerritoryScope } from "@/modules/assignments/scope";
import type { CompanySettings } from "@/modules/settings/schema";
import { notify } from "@/modules/notifications/notify";
import { managerOf } from "@/modules/notifications/recipients";
import { monthRange } from "./issue";
import { doctorAlertThreshold, isDoctorExcess } from "./reconcile-rules";
import type { SampleAlertDto, SampleAlertStatus } from "./schema";
import { mpoIdsInScope } from "./service";

const doctorName = async (id: string) =>
  (await db.doctor.findFirst({ where: { id }, select: { name: true } }))?.name ?? "";
const mpoName = async (id: string) =>
  (await db.user.findFirst({ where: { id }, select: { name: true } }))?.name ?? "";

/**
 * After samples were issued on a visit: if the doctor's month total (all MPOs) reached the alert
 * share of the limit, raise DOCTOR_EXCESS (once per doctor per month; later issues update it).
 */
export async function raiseDoctorExcess(
  mpoId: string,
  doctorId: string,
  visitAt: Date,
  settings: Pick<CompanySettings, "sampleLimitPerDoctorPerMonth" | "sampleAlertDoctorPct">,
): Promise<void> {
  const day = dhakaDate(visitAt);
  const month = day.slice(0, 7);
  const limit = settings.sampleLimitPerDoctorPerMonth;
  const sum = await db.sampleLedger.aggregate({
    where: { type: "ISSUE", doctorId, dcr: { checkInAt: monthRange(day) } },
    _sum: { qty: true },
  });
  const total = -(sum._sum.qty ?? 0);
  if (!isDoctorExcess(total, limit, settings.sampleAlertDoctorPct)) return;
  const threshold = doctorAlertThreshold(limit, settings.sampleAlertDoctorPct);
  await db.sampleAlert.upsert({
    where: { tenantId_key: { tenantId: getTenantId(), key: `doctor:${doctorId}:${month}` } },
    create: {
      key: `doctor:${doctorId}:${month}`,
      kind: "DOCTOR_EXCESS",
      month,
      mpoId,
      doctorId,
      qty: total,
      threshold,
    },
    update: { qty: total, threshold, mpoId },
  });
  await notify({
    type: "sample.doctor_excess",
    to: async () => [await managerOf(mpoId)],
    params: { doctor: await doctorName(doctorId), month, qty: total },
    // Later issues in the month update the alert; the manager hears about it once.
    dedupeKey: `sample.doctor_excess:${doctorId}:${month}`,
  });
}

/** STOCK_MISMATCH for a submitted count (once per count; a resubmission updates it). */
export async function raiseStockMismatch(
  count: { id: string; mpoId: string; month: string },
  mismatch: number,
  threshold: number,
): Promise<void> {
  const key = `count:${count.id}`;
  await db.sampleAlert.upsert({
    where: { tenantId_key: { tenantId: getTenantId(), key } },
    create: {
      key,
      kind: "STOCK_MISMATCH",
      month: count.month,
      mpoId: count.mpoId,
      countId: count.id,
      qty: mismatch,
      threshold,
    },
    update: { qty: mismatch, threshold, status: "OPEN", resolvedAt: null, resolvedById: null },
  });
  await notify({
    type: "sample.stock_mismatch",
    to: async () => [await managerOf(count.mpoId)],
    params: { name: await mpoName(count.mpoId), month: count.month, qty: mismatch },
    dedupeKey: `sample.stock_mismatch:${count.id}:${mismatch}`,
  });
}

/** Alerts about MPOs in the viewer's scope (never about the viewer themselves). */
async function visibleWhere(viewer: SessionUser): Promise<Prisma.SampleAlertWhereInput> {
  const scope = await getTerritoryScope(viewer);
  const notSelf = { mpoId: { not: viewer.id } };
  if (scope.all) return notSelf;
  const ids = await mpoIdsInScope(scope.territoryIds);
  return { AND: [notSelf, { mpoId: { in: ids } }] };
}

const select = {
  id: true,
  kind: true,
  status: true,
  month: true,
  qty: true,
  threshold: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
  resolveNote: true,
  countId: true,
  mpo: { select: { id: true, name: true } },
  doctor: { select: { id: true, name: true } },
  resolvedBy: { select: { name: true } },
} satisfies Prisma.SampleAlertSelect;

function toDto(r: Prisma.SampleAlertGetPayload<{ select: typeof select }>): SampleAlertDto {
  return {
    id: r.id,
    kind: r.kind,
    status: r.status,
    month: r.month,
    qty: r.qty,
    threshold: r.threshold,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    mpo: r.mpo,
    doctor: r.doctor,
    countId: r.countId,
    resolved: r.resolvedAt
      ? { at: r.resolvedAt.toISOString(), by: r.resolvedBy?.name ?? "", note: r.resolveNote }
      : null,
  };
}

export async function listAlerts(
  viewer: SessionUser,
  q: { status: SampleAlertStatus },
): Promise<SampleAlertDto[]> {
  const rows = await db.sampleAlert.findMany({
    where: { AND: [await visibleWhere(viewer), { status: q.status }] },
    select,
    orderBy: { updatedAt: "desc" },
    take: 200,
  });
  return rows.map(toDto);
}

/** OPEN → RESOLVED with a note, by a manager who can see the alert. */
export async function resolveAlert(
  user: SessionUser,
  id: string,
  note: string,
  meta: RequestMeta,
): Promise<SampleAlertDto> {
  const where = { AND: [await visibleWhere(user), { id }] };
  const found = await db.sampleAlert.findFirst({ where, select: { id: true } });
  if (!found) throw new AppError("NOT_FOUND", "Alert not found");
  const moved = await db.sampleAlert.updateMany({
    where: { id, status: "OPEN" },
    data: {
      status: "RESOLVED",
      resolvedAt: new Date(),
      resolvedById: user.id,
      resolveNote: note.trim() || null,
    },
  });
  if (!moved.count) {
    throw new AppError("CONFLICT", "This alert is already resolved", { reason: "not_open" });
  }
  await audit(user, meta, {
    entity: "SampleAlert",
    entityId: id,
    action: "sample_alert.resolve",
    before: { status: "OPEN" },
    after: { status: "RESOLVED", note: note.trim() || null },
  });
  return toDto(await db.sampleAlert.findFirstOrThrow({ where: { id }, select }));
}
