import { addDays, dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import type { SystemRoleKey } from "@/lib/permissions";
import { CATEGORIES } from "@/modules/notifications/catalog";
import type { DemoContext, DemoUser } from "./context";

const ORG = [
  { type: "ZONE", code: "BD", name: "Bangladesh", parent: null },
  { type: "REGION", code: "DHK", name: "Dhaka Region", parent: "BD" },
  { type: "REGION", code: "CTG", name: "Chattogram Region", parent: "BD" },
  { type: "AREA", code: "DHK-S", name: "Dhaka South Area", parent: "DHK" },
  { type: "AREA", code: "DHK-N", name: "Dhaka North Area", parent: "DHK" },
  { type: "AREA", code: "CTG-C", name: "Chattogram City Area", parent: "CTG" },
  { type: "TERRITORY", code: "DHN-1", name: "Dhanmondi", parent: "DHK-S" },
  { type: "TERRITORY", code: "MTJ-1", name: "Motijheel", parent: "DHK-S" },
  { type: "TERRITORY", code: "UTT-1", name: "Uttara", parent: "DHK-N" },
  { type: "TERRITORY", code: "MIR-1", name: "Mirpur", parent: "DHK-N" },
  { type: "TERRITORY", code: "AGR-1", name: "Agrabad", parent: "CTG-C" },
  { type: "TERRITORY", code: "PLH-1", name: "Panchlaish", parent: "CTG-C" },
] as const;

const CENTERS: Record<string, { lat: number; lng: number }> = {
  "DHN-1": { lat: 23.7461, lng: 90.3742 },
  "MTJ-1": { lat: 23.733, lng: 90.4172 },
  "UTT-1": { lat: 23.8759, lng: 90.3795 },
  "MIR-1": { lat: 23.8069, lng: 90.3687 },
  "AGR-1": { lat: 22.3252, lng: 91.8123 },
  "PLH-1": { lat: 22.3656, lng: 91.8343 },
};

/** Invented people. `node`: the territory they cover or the unit they manage. */
const PEOPLE: { key: string; name: string; role: SystemRoleKey; node?: string }[] = [
  { key: "admin", name: "Farhana Kabir", role: "SUPER_ADMIN" },
  { key: "nsm", name: "Mizanur Rahman", role: "NATIONAL_SALES_MANAGER", node: "BD" },
  { key: "rm.dhaka", name: "Shahidul Islam", role: "REGIONAL_MANAGER", node: "DHK" },
  { key: "rm.ctg", name: "Nasrin Akter", role: "REGIONAL_MANAGER", node: "CTG" },
  { key: "am.south", name: "Karim Ahmed", role: "AREA_MANAGER", node: "DHK-S" },
  { key: "am.north", name: "Sabina Yasmin", role: "AREA_MANAGER", node: "DHK-N" },
  { key: "am.ctg", name: "Jamal Uddin", role: "AREA_MANAGER", node: "CTG-C" },
  { key: "mpo", name: "Rahim Uddin", role: "MPO", node: "DHN-1" },
  { key: "mpo.motijheel", name: "Tania Sultana", role: "MPO", node: "MTJ-1" },
  { key: "mpo.uttara", name: "Arif Hossain", role: "MPO", node: "UTT-1" },
  { key: "mpo.mirpur", name: "Sumaiya Islam", role: "MPO", node: "MIR-1" },
  { key: "mpo.agrabad", name: "Rezaul Karim", role: "MPO", node: "AGR-1" },
  { key: "mpo.panchlaish", name: "Moushumi Das", role: "MPO", node: "PLH-1" },
  { key: "product", name: "Imran Chowdhury", role: "PRODUCT_MANAGER" },
  { key: "depot.dhaka", name: "Abdul Mannan", role: "DEPOT_MANAGER" },
  { key: "depot.ctg", name: "Ruma Barua", role: "DEPOT_MANAGER" },
  { key: "distributor", name: "Habib Traders Desk", role: "DISTRIBUTOR" },
  { key: "distributor.ctg", name: "Bay Distribution Desk", role: "DISTRIBUTOR" },
  { key: "accounts", name: "Selina Parvin", role: "ACCOUNTS_HR" },
];

export const demoEmail = (key: string, domain: string): string => `${key}@${domain}`;

/** Org tree, one person per role and place, and who covers what since when. */
export async function seedPeople(
  ctx: DemoContext,
  input: { passwordHash: string | null; emailDomain: string; roleIds: Record<string, string> },
): Promise<void> {
  for (const n of ORG) {
    const row = await db.orgNode.create({
      data: {
        type: n.type,
        code: n.code,
        name: n.name,
        parentId: n.parent ? ctx.nodeId[n.parent] : null,
      },
      select: { id: true },
    });
    ctx.nodeId[n.code] = row.id;
  }

  // The org started before the history does, so every visit and order falls in an assignment.
  const start = addDays(ctx.today, -(ctx.months * 31 + 60));
  const byKey = new Map<string, DemoUser>();
  for (const p of PEOPLE) {
    const email = demoEmail(p.key, input.emailDomain);
    const { id } = await db.user.create({
      data: { name: p.name, email, passwordHash: input.passwordHash },
      select: { id: true },
    });
    await db.userRole.create({ data: { userId: id, roleId: input.roleIds[p.role] } });
    const user: DemoUser = { id, name: p.name, email, role: p.role };
    ctx.users.push(user);
    byKey.set(p.key, user);
    if (!p.node) continue;
    const span = { startDate: dayToDate(start), endDate: null };
    if (p.role === "MPO")
      await db.territoryAssignment.create({
        data: { userId: id, territoryId: ctx.nodeId[p.node], ...span },
      });
    else
      await db.managerAssignment.create({
        data: { managerId: id, nodeId: ctx.nodeId[p.node], ...span },
      });
  }

  // An earlier transfer, as the effective-dated history shows it: closed row, then a new one.
  const before = addDays(start, -90);
  await db.territoryAssignment.create({
    data: {
      userId: byKey.get("mpo")!.id,
      territoryId: ctx.nodeId["MTJ-1"],
      startDate: dayToDate(before),
      endDate: dayToDate(start),
    },
  });

  // The addresses are invented: nothing may be sent to them.
  await db.notificationPreference.createMany({
    data: ctx.users.flatMap((u) =>
      CATEGORIES.map((category) => ({
        userId: u.id,
        category,
        inApp: true,
        email: false,
        sms: false,
      })),
    ),
  });

  for (const n of ORG.filter((o) => o.type === "TERRITORY")) {
    const mpo = PEOPLE.find((p) => p.role === "MPO" && p.node === n.code)!;
    ctx.territories.push({
      id: ctx.nodeId[n.code],
      code: n.code,
      areaCode: n.parent,
      mpoId: byKey.get(mpo.key)!.id,
      depotIndex: n.parent.startsWith("CTG") ? 1 : 0,
      center: CENTERS[n.code],
      doctors: [],
      pharmacies: [],
    });
  }
}

export const userWithRole = (ctx: DemoContext, role: SystemRoleKey, index = 0): DemoUser =>
  ctx.users.filter((u) => u.role === role)[index];
