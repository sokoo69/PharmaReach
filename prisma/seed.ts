import "dotenv/config";
import { randomBytes } from "node:crypto";
import { unscopedDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";
import { SYSTEM_ROLES } from "../src/lib/permissions";
import { syncSystemRoles } from "../src/modules/tenants/provision";

async function seedTenant() {
  return unscopedDb.tenant.upsert({
    where: { slug: "demo" },
    update: {},
    create: { name: "Demo Pharma Ltd", slug: "demo" },
  });
}

async function seedSuperAdmin() {
  const email = process.env.SEED_SUPERADMIN_EMAIL || "superadmin@pharmareach.local";
  const envPassword = process.env.SEED_SUPERADMIN_PASSWORD;
  const existing = await unscopedDb.user.findUnique({ where: { email } });
  if (existing) {
    // Setting SEED_SUPERADMIN_PASSWORD resets an existing super admin's password.
    if (envPassword) {
      await unscopedDb.user.update({
        where: { id: existing.id },
        data: { passwordHash: await hashPassword(envPassword) },
      });
    }
    return { email, password: null };
  }

  const password = envPassword || randomBytes(12).toString("base64url");
  await unscopedDb.user.create({
    data: {
      email,
      name: "Super Admin",
      passwordHash: await hashPassword(password),
      isSuperAdmin: true,
      locale: "en",
    },
  });
  return { email, password: envPassword ? null : password };
}

async function main() {
  const tenant = await seedTenant();
  // Every company, not only the demo one: permissions of system roles change with releases.
  const tenants = await unscopedDb.tenant.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  for (const t of tenants) {
    await unscopedDb.$transaction((tx) => syncSystemRoles(tx, t.id));
  }
  // The demo company gets everything, with no end date (the plans come with the migrations).
  const enterprise = await unscopedDb.plan.findUnique({
    where: { code: "ENTERPRISE" },
    select: { id: true },
  });
  const hasPlan = await unscopedDb.subscription.count({ where: { tenantId: tenant.id } });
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
  const admin = await seedSuperAdmin();

  console.log(`Tenant: ${tenant.slug} (${tenant.id})`);
  console.log(`System roles: ${Object.keys(SYSTEM_ROLES).join(", ")}`);
  console.log(`Super admin: ${admin.email}`);
  if (admin.password) console.log(`Generated super admin password (shown once): ${admin.password}`);
}

main()
  .then(() => unscopedDb.$disconnect())
  .catch(async (err: unknown) => {
    console.error(err);
    await unscopedDb.$disconnect();
    process.exit(1);
  });
