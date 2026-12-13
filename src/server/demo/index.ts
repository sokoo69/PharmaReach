/**
 * A filled example company: org, people for every role, doctors, visits, orders, stock, money and
 * requests waiting for a decision. Used by `npm run demo:seed` and by the security tests. Names,
 * brands and places are invented; no address or phone number can receive a message.
 */
import { Prisma } from "@/generated/prisma/client";
import { unscopedDb } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { runWithTenant } from "@/lib/tenant-context";
import { syncSystemRoles } from "@/modules/tenants/provision";
import { seedCatalog } from "./catalog";
import { newContext, type DemoContext } from "./context";
import { seedField } from "./field";
import { seedOffice } from "./office";
import { seedPeople } from "./people";
import { seedTrade } from "./trade";

export type DemoOptions = {
  /** Months of history (at least 2: the incentive of two months ago is paid). */
  months: number;
  /** Without a password nobody can sign in (tests). */
  password: string | null;
  /** Login emails are unique across companies. */
  emailDomain: string;
};

export async function seedDemo(tenantId: string, options: DemoOptions): Promise<DemoContext> {
  const ctx = newContext(tenantId, Math.max(2, options.months));
  const roleIds = await unscopedDb.$transaction((tx) => syncSystemRoles(tx, tenantId));
  const passwordHash = options.password ? await hashPassword(options.password) : null;
  await runWithTenant(tenantId, async () => {
    await seedPeople(ctx, { passwordHash, emailDomain: options.emailDomain, roleIds });
    await seedCatalog(ctx);
    await seedField(ctx);
    await seedTrade(ctx);
    await seedOffice(ctx);
  });
  return ctx;
}

/** Every model that belongs to a company. */
export const TENANT_MODELS = Object.values(Prisma.ModelName).filter(
  (m) => m !== "Tenant" && m !== "Plan",
);

type Deletable = { deleteMany: (args: { where: { tenantId: string } }) => Promise<unknown> };
export const modelDelegate = (client: object, model: string) =>
  (client as Record<string, unknown>)[model[0].toLowerCase() + model.slice(1)];

/**
 * Deletes everything a company has, keeping the company itself. Rows that others still point at
 * fail and are tried again in the next round, so no order has to be kept up to date here.
 */
export async function wipeTenantData(
  tenantId: string,
  keep: readonly string[] = [],
): Promise<void> {
  let left = TENANT_MODELS.filter((m) => !keep.includes(m));
  // A unit cannot go before the units below it: flatten the tree first.
  await unscopedDb.orgNode.updateMany({ where: { tenantId }, data: { parentId: null } });
  while (left.length) {
    const blocked: typeof left = [];
    let reason: unknown;
    for (const model of left) {
      try {
        await (modelDelegate(unscopedDb, model) as Deletable).deleteMany({ where: { tenantId } });
      } catch (err) {
        // A foreign key or a check ("one target") still needs rows of another model gone.
        if (!(err instanceof Prisma.PrismaClientKnownRequestError)) throw err;
        reason = err;
        blocked.push(model);
      }
    }
    if (blocked.length === left.length)
      throw new Error(`Could not delete: ${blocked.join(", ")}`, { cause: reason });
    left = blocked;
  }
}
