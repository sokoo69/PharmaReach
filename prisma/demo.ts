/**
 * Fills the demo company with example data: `npm run demo:seed` (-- --reset to start over,
 * -- --months=3 for less history). Only ever touches the company with the slug "demo".
 */
import "dotenv/config";
import { randomBytes } from "node:crypto";
import { unscopedDb } from "../src/lib/db";
import { seedDemo, wipeTenantData } from "../src/server/demo";
import { ensureDemoTenant } from "../src/server/demo/tenant";

const EMAIL_DOMAIN = "demo.pharmareach.local";
const MIN_PASSWORD = 8;

async function main() {
  const args = process.argv.slice(2);
  const reset = args.includes("--reset");
  const months = Number(args.find((a) => a.startsWith("--months="))?.split("=")[1] ?? 6);
  if (!Number.isInteger(months) || months < 2 || months > 24)
    throw new Error("--months must be a whole number from 2 to 24");
  const given = process.env.DEMO_PASSWORD || null;
  if (given && given.length < MIN_PASSWORD)
    throw new Error(`DEMO_PASSWORD needs at least ${MIN_PASSWORD} characters`);

  const { id: tenantId } = await ensureDemoTenant();
  if (await unscopedDb.user.count({ where: { tenantId } })) {
    if (!reset) {
      console.log("The demo company already has people. To delete its data and start over:");
      console.log("  npm run demo:seed -- --reset");
      return;
    }
    console.log("Deleting the demo company's data...");
    await wipeTenantData(tenantId);
    await ensureDemoTenant();
  }

  console.log(`Writing ${months} months of demo data...`);
  const password = given ?? randomBytes(9).toString("base64url");
  const ctx = await seedDemo(tenantId, { months, password, emailDomain: EMAIL_DOMAIN });
  const people = await unscopedDb.user.findMany({
    where: { id: { in: ctx.users.map((u) => u.id) } },
    select: { id: true, email: true },
  });
  const email = new Map(people.map((p) => [p.id, p.email]));
  console.log("\nSign in with one of these:");
  for (const u of ctx.users) console.log(`  ${email.get(u.id)!.padEnd(44)} ${u.role}`);
  console.log(
    given
      ? "\nPassword: the one in DEMO_PASSWORD"
      : `\nPassword for all of them (shown once): ${password}`,
  );
}

main()
  .then(() => unscopedDb.$disconnect())
  .catch(async (err: unknown) => {
    console.error(err);
    await unscopedDb.$disconnect();
    process.exit(1);
  });
