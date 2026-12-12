/**
 * Depot stock alerts: the daily job (src/worker) calls runStockAlerts for every active company.
 * Idempotent: an alert is keyed (./rules.ts), refreshed while true, resolved when it clears and
 * reopened if it comes back.
 */
import type { SessionUser } from "@/lib/api";
import { audit, type RequestMeta } from "@/lib/audit";
import { dateToDay, dhakaDate } from "@/lib/dates";
import { db, unscopedDb } from "@/lib/db";
import { getTenantId, runWithTenant } from "@/lib/tenant-context";
import { depotWhere, getDepotScope } from "@/modules/depots/scope";
import { getCompanySettings } from "@/modules/settings/service";
import { notify } from "@/modules/notifications/notify";
import { depotStaff } from "@/modules/notifications/recipients";
import { wantedAlerts, type AlertKind } from "./rules";

export type StockAlertRun = { open: number; raised: number; resolved: number };

/** Checks every depot of the current company now. */
export async function runStockAlerts(at: Date = new Date()): Promise<StockAlertRun> {
  const tenantId = getTenantId();
  const settings = await getCompanySettings();
  const lines = await db.stockItem.findMany({
    where: { depot: { deletedAt: null }, product: { deletedAt: null } },
    select: { id: true, depotId: true, productId: true, expiry: true, qty: true },
  });
  const wanted = wantedAlerts(
    lines.map((l) => ({ ...l, expiry: dateToDay(l.expiry) })),
    {
      today: dhakaDate(at),
      lowStockUnits: settings.lowStockUnits,
      nearExpiryDays: settings.nearExpiryDays,
    },
  );
  const open = await db.stockAlert.findMany({
    where: { status: "OPEN" },
    select: { id: true, key: true },
  });
  const openKeys = new Set(open.map((a) => a.key));
  let raised = 0;
  const raisedAt = new Map<string, number>();
  for (const w of wanted) {
    if (!openKeys.has(w.key)) {
      raised++;
      raisedAt.set(w.depotId, (raisedAt.get(w.depotId) ?? 0) + 1);
    }
    const fields = {
      kind: w.kind,
      depotId: w.depotId,
      productId: w.productId,
      stockItemId: w.stockItemId,
      qty: w.qty,
      threshold: w.threshold,
      lastSeenAt: at,
    };
    await db.stockAlert.upsert({
      where: { tenantId_key: { tenantId, key: w.key } },
      create: { key: w.key, ...fields },
      update: { ...fields, status: "OPEN", resolvedAt: null },
    });
  }
  const still = new Set(wanted.map((w) => w.key));
  const cleared = open.filter((a) => !still.has(a.key)).map((a) => a.id);
  if (cleared.length) {
    await db.stockAlert.updateMany({
      where: { id: { in: cleared } },
      data: { status: "RESOLVED", resolvedAt: at },
    });
  }
  await tellDepots(raisedAt);
  return { open: wanted.length, raised, resolved: cleared.length };
}

/** One message per depot with the number of new alerts, not one per product. */
async function tellDepots(raised: ReadonlyMap<string, number>): Promise<void> {
  if (!raised.size) return;
  const depots = await db.depot.findMany({
    where: { id: { in: [...raised.keys()] } },
    select: { id: true, name: true },
  });
  for (const d of depots) {
    await notify({
      type: "stock.raised",
      to: () => depotStaff(d.id),
      params: { count: raised.get(d.id) ?? 0, depot: d.name },
    });
  }
}

/** The job: every active company, one after another (a failure in one does not stop the rest). */
export async function runStockAlertsForAll(tenantId?: string): Promise<void> {
  const tenants = tenantId
    ? [{ id: tenantId }]
    : await unscopedDb.tenant.findMany({
        where: { status: "ACTIVE", deletedAt: null },
        select: { id: true },
      });
  for (const t of tenants) {
    try {
      const r = await runWithTenant(t.id, () => runStockAlerts());
      console.log(
        `[stock-alerts] ${t.id}: ${r.open} open, ${r.raised} new, ${r.resolved} resolved`,
      );
    } catch (err) {
      console.error(`[stock-alerts] ${t.id} failed`, err);
    }
  }
}

export type StockAlertDto = {
  id: string;
  kind: AlertKind;
  depot: { id: string; code: string; name: string };
  product: { id: string; code: string; name: string };
  batch: { batchNo: string; expiry: string } | null;
  qty: number;
  threshold: number;
  since: string;
};

const KIND_ORDER: Record<AlertKind, number> = { EXPIRED: 0, NEAR_EXPIRY: 1, LOW_STOCK: 2 };

/** Open alerts for the depots the user may see; most urgent first. */
export async function listStockAlerts(
  user: SessionUser,
  q: { depotId?: string; kind?: AlertKind },
): Promise<StockAlertDto[]> {
  const scope = await getDepotScope(user);
  const ref = { select: { id: true, code: true, name: true } } as const;
  const rows = await db.stockAlert.findMany({
    where: {
      status: "OPEN",
      ...depotWhere(scope),
      ...(q.depotId && { depotId: q.depotId }),
      ...(q.kind && { kind: q.kind }),
    },
    select: {
      id: true,
      kind: true,
      qty: true,
      threshold: true,
      createdAt: true,
      depot: ref,
      product: ref,
      stockItem: { select: { batchNo: true, expiry: true } },
    },
    take: 500,
  });
  return rows
    .map((r) => ({
      id: r.id,
      kind: r.kind as AlertKind,
      depot: r.depot,
      product: r.product,
      batch: r.stockItem
        ? { batchNo: r.stockItem.batchNo, expiry: dateToDay(r.stockItem.expiry) }
        : null,
      qty: r.qty,
      threshold: r.threshold,
      since: r.createdAt.toISOString(),
    }))
    .sort(
      (a, b) =>
        KIND_ORDER[a.kind] - KIND_ORDER[b.kind] ||
        (a.kind === "LOW_STOCK" ? a.qty - b.qty : a.threshold - b.threshold) ||
        a.product.name.localeCompare(b.product.name),
    );
}

/** "Check now" from the inventory screen: same scan as the daily job, for this company. */
export async function runStockAlertsNow(
  user: SessionUser,
  meta: RequestMeta,
): Promise<StockAlertRun> {
  const result = await runStockAlerts();
  await audit(user, meta, {
    entity: "StockAlert",
    entityId: "scan",
    action: "stock_alert.run",
    after: result,
  });
  return result;
}
