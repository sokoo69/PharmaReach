import { unscopedDb } from "@/lib/db";

/** The one company demo data may be written to (and wiped from). */
export const DEMO_SLUG = "demo";

/** The demo company on the full plan with no end date (the plans come with the migrations). */
export async function ensureDemoTenant(): Promise<{ id: string; slug: string }> {
  const tenant = await unscopedDb.tenant.upsert({
    where: { slug: DEMO_SLUG },
    update: {},
    create: { name: "Demo Pharma Ltd", slug: DEMO_SLUG },
    select: { id: true, slug: true },
  });
  const [enterprise, hasPlan] = await Promise.all([
    unscopedDb.plan.findUnique({ where: { code: "ENTERPRISE" }, select: { id: true } }),
    unscopedDb.subscription.count({ where: { tenantId: tenant.id } }),
  ]);
  if (enterprise && !hasPlan) {
    await unscopedDb.subscription.create({
      data: {
        tenantId: tenant.id,
        planId: enterprise.id,
        status: "ACTIVE",
        startDate: new Date(),
      },
    });
  }
  return tenant;
}
