import "dotenv/config";
import { randomBytes } from "node:crypto";
import { db, unscopedDb } from "../src/lib/db";
import { hashPassword } from "../src/lib/password";
import { SYSTEM_ROLES, type SystemRoleKey } from "../src/lib/permissions";
import { runWithTenant } from "../src/lib/tenant-context";

async function seedTenant() {
  return unscopedDb.tenant.upsert({
    where: { slug: "demo" },
    update: {},
    create: { name: "Demo Pharma Ltd", slug: "demo" },
  });
}

/** Runs inside the tenant context, so the scoped client adds tenantId. Idempotent. */
async function seedSystemRoles() {
  for (const [key, def] of Object.entries(SYSTEM_ROLES) as [
    SystemRoleKey,
    (typeof SYSTEM_ROLES)[SystemRoleKey],
  ][]) {
    const existing = await db.role.findFirst({ where: { key } });
    const role = existing
      ? await db.role.update({
          where: { id: existing.id },
          data: { name: def.name, isSystem: true },
        })
      : await db.role.create({ data: { key, name: def.name, isSystem: true } });

    await db.rolePermission.deleteMany({ where: { roleId: role.id } });
    await db.rolePermission.createMany({
      data: def.permissions.map((permission) => ({ roleId: role.id, permission })),
    });
  }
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
  await runWithTenant(tenant.id, seedSystemRoles);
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
