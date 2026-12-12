/**
 * Product / Marketing Manager overview: how the promoted products did in a month and where the
 * samples are. Company-wide, so the route asks for org:national.
 */
import { addDays, dateToDay, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { getTenantId } from "@/lib/tenant-context";
import { pct } from "@/modules/reports/rules";
import { batchAvailable, isExpired } from "@/modules/samples/rules";
import type { MarketingOverview, SampleOverviewRow } from "./schema";

type CallStats = {
  productId: string;
  detailed: bigint;
  doctors: bigint;
  positive: bigint;
  answered: bigint;
};

export async function marketingOverview(month: string): Promise<MarketingOverview> {
  const first = `${month}-01`;
  const next = `${addDays(first, 31).slice(0, 7)}-01`;
  const instants = { gte: dhakaDayStart(first), lt: dhakaDayStart(next) };
  const [products, calls, sales, batches, ledger, allocations, issues] = await Promise.all([
    db.product.findMany({
      where: { deletedAt: null },
      select: {
        id: true,
        code: true,
        name: true,
        isFocus: true,
        literatureUrl: true,
      },
      orderBy: [{ isFocus: "desc" }, { name: "asc" }],
    }),
    db.$queryRaw<CallStats[]>`
      SELECT p."productId",
             COUNT(*) FILTER (WHERE p.detailed) AS detailed,
             COUNT(DISTINCT d."doctorId") FILTER (WHERE p.detailed) AS doctors,
             COUNT(*) FILTER (WHERE p.response = 'POSITIVE') AS positive,
             COUNT(p.response) AS answered
        FROM "DcrProduct" p JOIN "Dcr" d ON d.id = p."dcrId"
       WHERE p."tenantId" = ${getTenantId()}
         AND d."checkInAt" >= ${instants.gte} AND d."checkInAt" < ${instants.lt}
       GROUP BY p."productId"`,
    db.orderItem.groupBy({
      by: ["productId"],
      where: { order: { status: "DELIVERED", orderedAt: instants } },
      _sum: { qty: true, lineTotal: true },
    }),
    db.sampleBatch.findMany({
      select: { id: true, productId: true, expiry: true, qtyReceived: true },
    }),
    db.sampleLedger.groupBy({ by: ["batchId", "type"], _sum: { qty: true } }),
    db.sampleAllocation.groupBy({
      by: ["productId"],
      where: { month, qty: { gt: 0 } },
      _sum: { qty: true },
      _count: { mpoId: true },
    }),
    db.sampleLedger.groupBy({
      by: ["batchId"],
      where: { type: "ISSUE", createdAt: instants },
      _sum: { qty: true },
    }),
  ]);

  const callsBy = new Map(calls.map((c) => [c.productId, c]));
  const salesBy = new Map(sales.map((s) => [s.productId, s._sum]));
  const today = dhakaDate(new Date());
  const samples = new Map<string, SampleOverviewRow>(
    products.map((p) => [
      p.id,
      {
        productId: p.id,
        code: p.code,
        name: p.name,
        isFocus: p.isFocus,
        allocated: 0,
        mpos: 0,
        issued: 0,
        held: 0,
        available: 0,
        expired: 0,
      },
    ]),
  );
  for (const a of allocations) {
    const row = samples.get(a.productId);
    if (row) {
      row.allocated = a._sum.qty ?? 0;
      row.mpos = a._count.mpoId;
    }
  }
  const issuedBy = new Map(issues.map((i) => [i.batchId, i._sum.qty ?? 0]));
  for (const b of batches) {
    const row = samples.get(b.productId);
    if (!row) continue;
    const entries = ledger
      .filter((l) => l.batchId === b.id)
      .map((l) => ({ type: l.type, qty: l._sum.qty ?? 0 }));
    const central = batchAvailable(b.qtyReceived, entries);
    if (isExpired(dateToDay(b.expiry), today)) row.expired += central;
    else row.available += central;
    row.held += entries.reduce((n, e) => n + e.qty, 0);
    // Ledger issues are negative; + 0 avoids a -0.
    row.issued += -(issuedBy.get(b.id) ?? 0) + 0;
  }

  return {
    month,
    products: products.map((p) => {
      const c = callsBy.get(p.id);
      const s = salesBy.get(p.id);
      return {
        ...p,
        detailed: Number(c?.detailed ?? 0),
        doctors: Number(c?.doctors ?? 0),
        positivePct: pct(c?.positive ?? 0, c?.answered ?? 0),
        soldQty: s?.qty ?? 0,
        soldValue: s?.lineTotal?.toFixed(2) ?? "0.00",
      };
    }),
    // Products that never had samples only add noise.
    samples: [...samples.values()].filter(
      (r) => r.allocated || r.issued || r.held || r.available || r.expired,
    ),
  };
}
