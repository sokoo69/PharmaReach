import type { SessionUser } from "@/lib/api";
import { dateToDay, dayToDate, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db, type Db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { getTenantId } from "@/lib/tenant-context";
import { getCompanySettings } from "@/modules/settings/service";
import { checkIssue, type HeldBatch, type IssueLine } from "./issue-rules";

type Tx = Parameters<Parameters<Db["$transaction"]>[0]>[0];
type Client = Db | Tx;

/** Dhaka month [start, end) of a day, as instants. */
export function monthRange(day: string): { gte: Date; lt: Date } {
  const first = `${day.slice(0, 7)}-01`;
  const [y, m] = first.split("-").map(Number);
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  return { gte: dhakaDayStart(first), lt: dhakaDayStart(next) };
}

/**
 * What the rules need: the MPO's holding of the batches and the doctor's month so far. Queries run
 * one by one on `c` (inside a transaction, parallel queries would not run in parallel anyway).
 * The monthly limit comes from the caller, read before any transaction: a query on another
 * connection from inside one can wait on it.
 */
async function context(
  c: Client,
  mpoId: string,
  doctorId: string,
  lines: readonly IssueLine[],
  day: string,
  exceptDcrId?: string,
) {
  const batchIds = lines.map((l) => l.batchId);
  const [sums, batches, given] = await Promise.all([
    c.sampleLedger.groupBy({
      by: ["batchId"],
      where: { mpoId, batchId: { in: batchIds } },
      _sum: { qty: true },
    }),
    c.sampleBatch.findMany({ where: { id: { in: batchIds } }, select: { id: true, expiry: true } }),
    // Counted by the visit's day, so a visit synced late still lands in the right month.
    c.sampleLedger.aggregate({
      where: {
        type: "ISSUE",
        doctorId,
        dcr: { checkInAt: monthRange(day) },
        ...(exceptDcrId && { NOT: { dcrId: exceptDcrId } }),
      },
      _sum: { qty: true },
    }),
  ]);
  const heldBy = new Map(sums.map((s) => [s.batchId, s._sum.qty ?? 0]));
  const held = new Map<string, HeldBatch>(
    batches.map((b) => [
      b.id,
      { batchId: b.id, expiry: dateToDay(b.expiry), held: heldBy.get(b.id) ?? 0 },
    ]),
  );
  return {
    held,
    doctorMonthTotal: -(given._sum.qty ?? 0), // ISSUE rows are negative
  };
}

function fail(reason: string, batchId?: string): never {
  const messages: Record<string, string> = {
    no_stock: "You have no samples left of this batch",
    insufficient_stock: "You do not have that many samples of this batch",
    batch_expired: "This sample batch has expired",
    sample_limit: "This doctor would get more samples this month than allowed",
  };
  throw new AppError("VALIDATION", messages[reason] ?? "Samples cannot be given", {
    reason,
    batchId,
  });
}

/** Early check when the report is saved (no locks; check-out checks again under locks). */
export async function validateSampleDraft(
  user: SessionUser,
  doctorId: string | null,
  lines: readonly IssueLine[],
  visitAt: Date,
  dcrId: string,
): Promise<void> {
  if (!lines.length) return;
  if (!doctorId) {
    throw new AppError("VALIDATION", "Samples are given on doctor visits only", {
      reason: "samples_doctor_only",
    });
  }
  const day = dhakaDate(visitAt);
  const monthlyLimit = (await getCompanySettings()).sampleLimitPerDoctorPerMonth;
  const r = checkIssue({
    lines,
    day,
    monthlyLimit,
    ...(await context(db, user.id, doctorId, lines, day, dcrId)),
  });
  if (!r.ok) fail(r.reason, r.batchId);
}

/**
 * At check-out (inside its transaction): lock the MPO and the doctor, check again, then write one
 * ISSUE ledger row per line. The locks stop the MPO's stock or the doctor's monthly total from
 * changing between the check and the write.
 */
export async function issueForVisit(
  tx: Tx,
  user: SessionUser,
  dcr: { id: string; doctorId: string | null; checkInAt: Date },
  /** settings.sampleLimitPerDoctorPerMonth, read by the caller before the transaction. */
  monthlyLimit: number,
): Promise<number> {
  const lines = await tx.dcrSample.findMany({
    where: { dcrId: dcr.id },
    select: { batchId: true, qty: true },
  });
  if (!lines.length) return 0;
  if (!dcr.doctorId) fail("samples_doctor_only");
  await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${user.id} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  await tx.$queryRaw`SELECT id FROM "Doctor" WHERE id = ${dcr.doctorId} AND "tenantId" = ${getTenantId()} FOR UPDATE`;
  const day = dhakaDate(dcr.checkInAt);
  const r = checkIssue({
    lines,
    day,
    monthlyLimit,
    ...(await context(tx, user.id, dcr.doctorId, lines, day, dcr.id)),
  });
  if (!r.ok) fail(r.reason, r.batchId);
  await tx.sampleLedger.createMany({
    data: lines.map((l) => ({
      mpoId: user.id,
      batchId: l.batchId,
      type: "ISSUE" as const,
      qty: -l.qty,
      doctorId: dcr.doctorId,
      dcrId: dcr.id,
      createdById: user.id,
    })),
  });
  return lines.reduce((n, l) => n + l.qty, 0);
}

export type DoctorSampleHistory = {
  month: string;
  monthTotal: number;
  monthlyLimit: number;
  rows: {
    id: string;
    at: string;
    dcrId: string | null;
    mpo: string;
    product: { code: string; name: string };
    batchNo: string;
    qty: number;
  }[];
};

/** Samples a doctor received (all MPOs), newest first, with this month's total against the limit. */
export async function getDoctorSampleHistory(doctorId: string): Promise<DoctorSampleHistory> {
  const today = dhakaDate(new Date());
  const [rows, month, settings] = await Promise.all([
    db.sampleLedger.findMany({
      where: { type: "ISSUE", doctorId },
      select: {
        id: true,
        qty: true,
        createdAt: true,
        dcrId: true,
        dcr: { select: { checkInAt: true } },
        mpo: { select: { name: true } },
        batch: { select: { batchNo: true, product: { select: { code: true, name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    db.sampleLedger.aggregate({
      where: { type: "ISSUE", doctorId, dcr: { checkInAt: monthRange(today) } },
      _sum: { qty: true },
    }),
    getCompanySettings(),
  ]);
  return {
    month: today.slice(0, 7),
    monthTotal: -(month._sum.qty ?? 0),
    monthlyLimit: settings.sampleLimitPerDoctorPerMonth,
    rows: rows.map((r) => ({
      id: r.id,
      at: (r.dcr?.checkInAt ?? r.createdAt).toISOString(),
      dcrId: r.dcrId,
      mpo: r.mpo.name,
      product: r.batch.product,
      batchNo: r.batch.batchNo,
      qty: -r.qty,
    })),
  };
}

/** The MPO's own holdings for the offline bundle (non-zero, not expired). */
export async function ownStock(mpoId: string) {
  const today = dhakaDate(new Date());
  const sums = await db.sampleLedger.groupBy({
    by: ["batchId"],
    where: { mpoId },
    _sum: { qty: true },
  });
  const held = sums.filter((s) => (s._sum.qty ?? 0) > 0);
  const batches = await db.sampleBatch.findMany({
    where: { id: { in: held.map((h) => h.batchId) }, expiry: { gt: dayToDate(today) } },
    select: {
      id: true,
      batchNo: true,
      expiry: true,
      product: { select: { id: true, name: true } },
    },
  });
  const qty = new Map(held.map((h) => [h.batchId, h._sum.qty ?? 0]));
  return batches
    .map((b) => ({
      batchId: b.id,
      batchNo: b.batchNo,
      expiry: dateToDay(b.expiry),
      productId: b.product.id,
      productName: b.product.name,
      qty: qty.get(b.id) ?? 0,
    }))
    .sort((a, b) => a.productName.localeCompare(b.productName) || a.expiry.localeCompare(b.expiry));
}
