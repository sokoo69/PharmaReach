import type { SessionUser } from "@/lib/api";
import { dayToDate, dhakaDate, dhakaDayEnd, dhakaDayStart } from "@/lib/dates";
import { db } from "@/lib/db";
import { getTerritoryScope, territoryWhere } from "@/modules/assignments/scope";
import { ownStock } from "@/modules/samples/issue";
import { getCompanySettings } from "@/modules/settings/service";
import { storedChambersSchema } from "@/modules/doctors/schema";
import { chambersOn, planDay } from "@/server/ai/day-route";
import type { OfflineBundle, OfflineDayPlan } from "./schema";

/** The user's own plan items for today, with display names, in planned order, and the best route. */
async function todayPlan(userId: string, today: string): Promise<OfflineDayPlan> {
  const [plan, checkIns] = await Promise.all([
    db.tourPlan.findFirst({
      where: { ownerId: userId, month: today.slice(0, 7) },
      select: {
        status: true,
        items: {
          where: { date: dayToDate(today) },
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            doctor: {
              select: { id: true, name: true, specialty: true, doctorClass: true, chambers: true },
            },
            pharmacy: { select: { id: true, name: true, address: true, lat: true, lng: true } },
          },
        },
      },
    }),
    db.dcr.findMany({
      where: { mpoId: userId, checkInAt: { gte: dhakaDayStart(today), lt: dhakaDayEnd(today) } },
      orderBy: { checkInAt: "asc" },
      select: { planItemId: true, checkInLat: true, checkInLng: true },
    }),
  ]);
  const route = planDay(
    (plan?.items ?? []).map((i) => ({
      id: i.id,
      places: i.doctor
        ? chambersOn(storedChambersSchema.parse(i.doctor.chambers), today)
        : i.pharmacy
          ? [{ ...i.pharmacy, hours: [], closed: false }]
          : [],
    })),
    checkIns.map((c) => ({ planItemId: c.planItemId, lat: c.checkInLat, lng: c.checkInLng })),
  );
  return {
    date: today,
    planStatus: plan?.status ?? null,
    route,
    items: (plan?.items ?? []).flatMap((i): OfflineDayPlan["items"] => {
      if (i.doctor) {
        const d = i.doctor;
        return [
          {
            id: i.id,
            kind: "DOCTOR" as const,
            targetId: d.id,
            name: d.name,
            detail: d.specialty,
            doctorClass: d.doctorClass,
            lat: null,
            lng: null,
          },
        ];
      }
      if (i.pharmacy) {
        const p = i.pharmacy;
        return [
          {
            id: i.id,
            kind: "PHARMACY" as const,
            targetId: p.id,
            name: p.name,
            detail: p.address,
            doctorClass: null,
            lat: p.lat,
            lng: p.lng,
          },
        ];
      }
      return [];
    }),
  };
}

/**
 * Data the MPO app keeps in IndexedDB: doctors and pharmacies in the user's territory scope,
 * active products, and today's plan. Same scope rules as the online screens.
 */
export async function getOfflineBundle(user: SessionUser): Promise<OfflineBundle> {
  const scope = await getTerritoryScope(user);
  const today = dhakaDate(new Date());
  const [doctors, products, pharmacies, plan, settings, sampleStock] = await Promise.all([
    db.doctor.findMany({
      where: { deletedAt: null, ...territoryWhere(scope) },
      select: {
        id: true,
        name: true,
        specialty: true,
        degree: true,
        doctorClass: true,
        chambers: true,
        territory: { select: { code: true } },
      },
      orderBy: { name: "asc" },
    }),
    db.product.findMany({
      where: { deletedAt: null },
      select: { id: true, code: true, name: true, price: true, isFocus: true },
      orderBy: [{ isFocus: "desc" }, { name: "asc" }],
    }),
    db.pharmacy.findMany({
      where: { deletedAt: null, ...territoryWhere(scope) },
      select: {
        id: true,
        name: true,
        address: true,
        status: true,
        creditLimit: true,
        dueAmount: true,
        territory: { select: { code: true } },
      },
      orderBy: { name: "asc" },
    }),
    todayPlan(user.id, today),
    getCompanySettings(),
    ownStock(user.id),
  ]);
  return {
    userId: user.id,
    tenantId: user.tenantId,
    generatedAt: new Date().toISOString(),
    doctors: doctors.map((d) => ({
      id: d.id,
      name: d.name,
      specialty: d.specialty,
      degree: d.degree,
      doctorClass: d.doctorClass,
      territoryCode: d.territory.code,
      chambers: storedChambersSchema.parse(d.chambers),
    })),
    products: products.map((p) => ({ ...p, price: p.price.toFixed(2) })),
    pharmacies: pharmacies.map((p) => ({
      id: p.id,
      name: p.name,
      address: p.address,
      territoryCode: p.territory.code,
      status: p.status,
      creditLimit: p.creditLimit.toFixed(2),
      dueAmount: p.dueAmount.toFixed(2),
    })),
    today: plan,
    rules: {
      radiusM: settings.gpsRadiusM,
      maxAccuracyM: settings.gpsAccuracyM,
      photoRequired: settings.photoProofRequired,
      sampleLimit: settings.sampleLimitPerDoctorPerMonth,
    },
    sampleStock,
  };
}
