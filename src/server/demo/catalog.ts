import { randomUUID } from "node:crypto";
import { addDays, dayToDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { between, pick, type DemoContext } from "./context";
import { userWithRole } from "./people";

/** Invented brands: no real company's products. */
const PRODUCTS = [
  { code: "PAR500", name: "Paralief 500", price: "1.20" },
  { code: "OME20", name: "Omecure 20", price: "5.00" },
  { code: "AZI500", name: "Azirex 500", price: "35.00" },
  { code: "LOS50", name: "Losapress 50", price: "8.00" },
  { code: "MET850", name: "Metfogen 850", price: "4.50" },
  { code: "CAL600", name: "Calcivit D", price: "7.00" },
  { code: "FEX120", name: "Fexolar 120", price: "8.50" },
  { code: "ROS10", name: "Rosutin 10", price: "20.00" },
];
const FOCUS = new Set(["AZI500", "ROS10"]);

const FIRST = ["Anwar", "Farhana", "Mahbub", "Nasrin", "Shafiqur", "Tanvir", "Rehana", "Kamrul"];
const LAST = ["Hossain", "Islam", "Alam", "Sultana", "Rahman", "Hasan", "Parvin", "Chowdhury"];
const SPECIALTIES = [
  { specialty: "Medicine", degree: "MBBS, FCPS (Medicine)" },
  { specialty: "Cardiology", degree: "MBBS, MD (Cardiology)" },
  { specialty: "Gynaecology", degree: "MBBS, FCPS (Gynae)" },
  { specialty: "Paediatrics", degree: "MBBS, DCH" },
  { specialty: "ENT", degree: "MBBS, DLO" },
];
const CLASSES = ["A", "A", "B", "B", "B", "C", "C", "B"] as const;
const SHOPS = ["Shanti", "Arogya", "Nirapod", "Sheba", "Alo"];
const EVENING = [{ days: ["SAT", "SUN", "MON", "TUE", "WED", "THU"], from: "10:00", to: "21:00" }];

const near = (ctx: DemoContext, c: { lat: number; lng: number }) => ({
  lat: Number((c.lat + (ctx.random() - 0.5) * 0.024).toFixed(6)),
  lng: Number((c.lng + (ctx.random() - 0.5) * 0.024).toFixed(6)),
});

async function seedPlaces(ctx: DemoContext): Promise<void> {
  for (const [t, territory] of ctx.territories.entries()) {
    const doctors = CLASSES.map((doctorClass, i) => {
      const s = SPECIALTIES[(i + t) % SPECIALTIES.length];
      const chamber = {
        id: randomUUID(),
        name: `${territory.code} Chamber ${i + 1}`,
        address: `House ${between(ctx, 1, 90)}, Road ${between(ctx, 1, 20)}`,
        ...near(ctx, territory.center),
        hours: i % 3 === 0 ? EVENING : [],
      };
      return {
        id: randomUUID(),
        territoryId: territory.id,
        name: `Dr. ${FIRST[(i + t) % FIRST.length]} ${LAST[(i * 3 + t) % LAST.length]}`,
        ...s,
        doctorClass,
        // Two of them have a birthday within days, for the reminder card.
        birthday: i < 2 ? dayToDate(`1975${addDays(ctx.today, i).slice(4)}`) : null,
        chambers: [chamber],
      };
    });
    await db.doctor.createMany({ data: doctors });
    territory.doctors = doctors.map((d) => ({
      id: d.id,
      doctorClass: d.doctorClass,
      chamber: d.chambers[0],
    }));

    const pharmacies = SHOPS.map((name, i) => ({
      id: randomUUID(),
      territoryId: territory.id,
      name: `${name} Pharmacy ${territory.code}`,
      ownerName: `${pick(ctx, FIRST)} ${pick(ctx, LAST)}`,
      address: `Shop ${i + 1}, Main Road`,
      ...near(ctx, territory.center),
      creditLimit: "150000.00",
    }));
    await db.pharmacy.createMany({ data: pharmacies });
    territory.pharmacies = pharmacies.map(({ id, lat, lng }) => ({ id, lat, lng }));
  }
}

async function seedDepots(ctx: DemoContext): Promise<void> {
  const list = [
    { code: "DEP-DHK", name: "Dhaka Central Depot", node: "DHK", distributor: "Habib Traders" },
    { code: "DEP-CTG", name: "Chattogram Depot", node: "CTG", distributor: "Bay Distribution" },
  ];
  for (const [i, d] of list.entries()) {
    const depot = await db.depot.create({
      data: { code: d.code, name: d.name, address: `${d.name} Road` },
      select: { id: true },
    });
    await db.depotCoverage.create({ data: { depotId: depot.id, nodeId: ctx.nodeId[d.node] } });
    const startDate = dayToDate(addDays(ctx.today, -(ctx.months * 31 + 60)));
    const manager = userWithRole(ctx, "DEPOT_MANAGER", i);
    await db.depotAssignment.create({
      data: { userId: manager.id, depotId: depot.id, startDate },
    });
    const distributor = await db.distributor.create({
      data: { code: `DST-${i + 1}`, name: d.distributor, depotId: depot.id },
      select: { id: true },
    });
    await db.distributorUser.create({
      data: {
        userId: userWithRole(ctx, "DISTRIBUTOR", i).id,
        distributorId: distributor.id,
        startDate,
      },
    });
    ctx.depots.push({
      id: depot.id,
      code: d.code,
      distributorId: distributor.id,
      managerId: manager.id,
    });
  }
}

/** Products, sample batches, doctors, pharmacies, depots and distributors. */
export async function seedCatalog(ctx: DemoContext): Promise<void> {
  ctx.products = PRODUCTS.map((p) => ({ id: randomUUID(), code: p.code, price: p.price }));
  await db.product.createMany({
    data: PRODUCTS.map((p, i) => ({
      id: ctx.products[i].id,
      ...p,
      isFocus: FOCUS.has(p.code),
    })),
  });
  ctx.batches = ctx.products.slice(0, 4).map((p) => ({ id: randomUUID(), productId: p.id }));
  await db.sampleBatch.createMany({
    data: ctx.batches.map((b, i) => ({
      id: b.id,
      productId: b.productId,
      batchNo: `S${i + 1}-${ctx.today.slice(2, 4)}`,
      // The last one expires soon, so the near-expiry warning has something to show.
      expiry: dayToDate(addDays(ctx.today, i === 3 ? 40 : 400)),
      qtyReceived: 20_000,
    })),
  });
  await seedPlaces(ctx);
  await seedDepots(ctx);
}
