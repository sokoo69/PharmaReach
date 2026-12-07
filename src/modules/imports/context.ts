import { dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { PERMS } from "@/lib/permissions";
import { can, type PermissionHolder } from "@/lib/rbac";
import { getTerritoryScope, inScope } from "@/modules/assignments/scope";
import type { ImportType } from "./schema";
import { dedupeKey, saleKey, type ImportContext } from "./validate";

export type ImportActor = PermissionHolder & { id: string; tenantId: string };

/** Fresh lookups for validateRows: territory codes (with scope), existing records, credit right. */
export async function buildImportContext(
  type: ImportType,
  actor: ImportActor,
  rows: readonly { values: Record<string, string> }[] = [],
): Promise<ImportContext> {
  const scope = await getTerritoryScope(actor);
  const nodes = await db.orgNode.findMany({
    where: { type: "TERRITORY", deletedAt: null },
    select: { id: true, code: true },
  });
  const territories = new Map(
    nodes.map((n) => [n.code.toUpperCase(), { id: n.id, inScope: inScope(scope, n.id) }]),
  );
  if (type === "SALES") {
    const invoices = [...new Set(rows.map((r) => (r.values.invoice_no ?? "").trim()))];
    return buildSalesContext(territories, invoices.filter(Boolean));
  }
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
    territories,
    existingKeys: new Set(existing.map((r) => dedupeKey(r.territoryId, r.name))),
    canCredit: can(actor, PERMS.pharmacy.credit),
  };
}

/**
 * Primary sales: distributors and products by code, and the lines already imported for the
 * invoice numbers in this file (case-insensitive), to refuse counting a sale twice.
 */
async function buildSalesContext(
  territories: ImportContext["territories"],
  invoiceNos: string[],
): Promise<ImportContext> {
  const [distributors, products, existing] = await Promise.all([
    db.distributor.findMany({ where: { deletedAt: null }, select: { id: true, code: true } }),
    db.product.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, price: true },
    }),
    db.salesImport.findMany({
      where: { invoiceNo: { in: invoiceNos, mode: "insensitive" } },
      select: { invoiceNo: true, productId: true },
    }),
  ]);
  return {
    territories,
    existingKeys: new Set(existing.map((r) => saleKey(r.invoiceNo, r.productId))),
    canCredit: false,
    distributors: new Map(distributors.map((d) => [d.code.toUpperCase(), d.id])),
    products: new Map(
      products.map((p) => [p.code.toUpperCase(), { id: p.id, price: p.price.toFixed(2) }]),
    ),
    today: dhakaDate(new Date()),
  };
}

/** Importing needs the type's create (or sales:import) permission. */
export const importPermission = (type: ImportType) =>
  type === "DOCTOR"
    ? PERMS.doctor.create
    : type === "PHARMACY"
      ? PERMS.pharmacy.create
      : PERMS.sales.import;
