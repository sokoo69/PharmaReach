/** Reads what the potential score and the next best action are built from, for one territory. */
import { addDays, dayToDate, dhakaDate, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { haversineMeters, type LatLng } from "@/lib/geo";
import { decimalToPaisa } from "@/lib/money";
import { storedChambersSchema } from "@/modules/doctors/schema";
import { getCompanySettings } from "@/modules/settings/service";
import { monthRange, planVisits } from "@/modules/visit-plan/plan";
import { countDoctorVisits } from "@/modules/visit-plan/visit-counts";
import type { DoctorFacts, ProductFacts } from "./next-best";
import { NEARBY_M, scorePotentials, WINDOW_DAYS, type Potential } from "./potential";

type Sales = Map<string, bigint>;

/** Ordered value (paisa) per pharmacy and product in the window; refused orders left out. */
async function pharmacySales(territoryId: string, from: Date) {
  const orders = await db.order.findMany({
    where: {
      territoryId,
      orderedAt: { gte: from },
      status: { notIn: ["CANCELLED", "REJECTED"] },
      pharmacy: { deletedAt: null },
    },
    select: {
      pharmacyId: true,
      pharmacy: { select: { lat: true, lng: true } },
      items: { select: { productId: true, lineTotal: true } },
    },
  });
  const by = new Map<string, { at: LatLng; products: Sales }>();
  for (const o of orders) {
    const entry = by.get(o.pharmacyId) ?? { at: o.pharmacy, products: new Map() as Sales };
    by.set(o.pharmacyId, entry);
    for (const i of o.items)
      entry.products.set(
        i.productId,
        (entry.products.get(i.productId) ?? BigInt(0)) + decimalToPaisa(i.lineTotal),
      );
  }
  return [...by.values()];
}

export type TerritoryFacts = {
  potentials: Potential[];
  doctors: DoctorFacts[];
  products: ProductFacts[];
};

export async function territoryFacts(
  mpoId: string,
  territoryId: string,
  now: Date,
): Promise<TerritoryFacts> {
  const today = dhakaDate(now);
  const from = dhakaDayStart(addDays(today, -WINDOW_DAYS));
  const [settings, doctors, products, pharmacies, planned] = await Promise.all([
    getCompanySettings(),
    db.doctor.findMany({
      where: { territoryId, deletedAt: null },
      select: { id: true, name: true, specialty: true, doctorClass: true, chambers: true },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true, isFocus: true },
    }),
    pharmacySales(territoryId, from),
    db.tourPlanItem.findMany({
      where: { date: dayToDate(today), doctorId: { not: null }, plan: { ownerId: mpoId } },
      select: { doctorId: true },
    }),
  ]);
  const ids = doctors.map((d) => d.id);
  const month = monthRange(today);
  const [visits, done] = await Promise.all([
    db.dcr.findMany({
      where: { doctorId: { in: ids }, checkInAt: { gte: from } },
      select: {
        doctorId: true,
        checkInAt: true,
        valid: true,
        products: { select: { productId: true, response: true } },
      },
      orderBy: { checkInAt: "desc" },
    }),
    countDoctorVisits(mpoId, ids, month),
  ]);
  const due = new Map(
    planVisits({ doctors, visits: done, visitsPerMonth: settings.visitsPerMonth, today }).map(
      (r) => [r.doctorId, r],
    ),
  );
  const plannedIds = new Set(planned.map((p) => p.doctorId));
  const visitsOf = Map.groupBy(visits, (v) => v.doctorId);

  const rows = doctors.map((d) => {
    const own = visitsOf.get(d.id) ?? [];
    const valid = own.filter((v) => v.valid);
    const chambers = storedChambersSchema.parse(d.chambers);
    const nearby = pharmacies.filter((p) =>
      chambers.some((c) => haversineMeters(c, p.at) <= NEARBY_M),
    );
    const detailed = valid.flatMap((v) =>
      v.products.map((p) => ({ ...p, day: dhakaDate(v.checkInAt) })),
    );
    const answers = (r: "POSITIVE" | "NEUTRAL" | "NEGATIVE") =>
      detailed.filter((x) => x.response === r).length;
    let nearbyPaisa = BigInt(0);
    for (const p of nearby) for (const v of p.products.values()) nearbyPaisa += v;
    return {
      doctor: d,
      chambers,
      detailed,
      lastVisit: own[0] ? dhakaDate(own[0].checkInAt) : null,
      soldNearby: new Set(nearby.flatMap((p) => [...p.products.keys()])),
      input: {
        doctorId: d.id,
        doctorClass: d.doctorClass,
        nearbyPaisa,
        responses: {
          positive: answers("POSITIVE"),
          neutral: answers("NEUTRAL"),
          negative: answers("NEGATIVE"),
        },
        visits: valid.length,
      },
    };
  });
  const potentials = scorePotentials(
    rows.map((r) => r.input),
    settings.visitsPerMonth,
  );
  return {
    potentials,
    products,
    doctors: rows.map((r, i) => ({
      doctorId: r.doctor.id,
      specialty: r.doctor.specialty,
      potential: potentials[i]!.score,
      due: due.get(r.doctor.id) ?? null,
      lastVisit: r.lastVisit,
      plannedToday: plannedIds.has(r.doctor.id),
      chambers: r.chambers,
      detailed: r.detailed,
      soldNearby: r.soldNearby,
    })),
  };
}
