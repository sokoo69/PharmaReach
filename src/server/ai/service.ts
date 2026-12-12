/**
 * Prescription potential and next best action for the MPO home screen. Worked out by rules when the
 * MPO opens the app, cached in DoctorPotential and NextBestAction. Both tables are caches of other
 * records, so filling them is not an audited change.
 */
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { dateToDay, dayToDate, dhakaDate } from "@/lib/dates";
import { db } from "@/lib/db";
import { aiQueue, type AiJobData } from "@/lib/queue";
import { getTenantId, runWithTenant } from "@/lib/tenant-context";
import { getTerritoryAt } from "@/modules/assignments/service";
import {
  actionSchema,
  explanationSchema,
  factorsSchema,
  type Action,
  type NextBestDto,
  type PotentialDto,
} from "@/modules/ai/schema";
import { explainKey, type ExplainItem } from "./explain";
import { territoryFacts } from "./facts";
import { nextBestActions } from "./next-best";
import type { Potential } from "./potential";
import { aiEnabled, getAiProvider, type AiProvider } from "./provider";

const TOP = 5;
/** New doctors, orders and settings show up after this long at most; the MPO's own visits at once. */
const MAX_AGE_MS = 3 * 3_600_000;
/** The same MPO's explanations are asked for at most this often. */
const EXPLAIN_EVERY_MS = 5 * 60_000;

const storedActions = z.array(actionSchema).catch([]);

/** Writes only rows that changed, so an explanation that still fits is kept. */
async function savePotentials(potentials: readonly Potential[], at: Date): Promise<void> {
  const stored = new Map(
    (
      await db.doctorPotential.findMany({
        where: { doctorId: { in: potentials.map((p) => p.doctorId) } },
        select: { doctorId: true, factors: true },
      })
    ).map((r) => [r.doctorId, JSON.stringify(factorsSchema.safeParse(r.factors).data)]),
  );
  const fresh = potentials.filter((p) => !stored.has(p.doctorId));
  if (fresh.length)
    await db.doctorPotential.createMany({
      data: fresh.map((p) => ({ ...p, computedAt: at })),
      skipDuplicates: true,
    });
  for (const p of potentials) {
    const before = stored.get(p.doctorId);
    if (before === undefined || before === JSON.stringify(factorsSchema.parse(p.factors))) continue;
    await db.doctorPotential.update({
      where: { doctorId: p.doctorId },
      data: { score: p.score, factors: p.factors, computedAt: at },
    });
  }
}

/** Today's suggestions from the cache, worked out again when they are out of date. */
async function currentActions(mpoId: string, territoryId: string, now: Date): Promise<Action[]> {
  const day = dhakaDate(now);
  const cached = await db.nextBestAction.findUnique({ where: { mpoId } });
  if (
    cached &&
    cached.territoryId === territoryId &&
    dateToDay(cached.day) === day &&
    now.getTime() - cached.computedAt.getTime() < MAX_AGE_MS
  ) {
    const changed = await db.dcr.findFirst({
      where: { mpoId, updatedAt: { gt: cached.computedAt } },
      select: { id: true },
    });
    if (!changed) return storedActions.parse(cached.actions);
  }
  const facts = await territoryFacts(mpoId, territoryId, now);
  const actions = nextBestActions(facts.doctors, facts.products, day);
  await savePotentials(facts.potentials, now);
  const row = { territoryId, day: dayToDate(day), actions, computedAt: now };
  await db.nextBestAction.upsert({
    where: { mpoId },
    create: { mpoId, ...row },
    update: row,
  });
  return actions;
}

const potentialSelect = {
  doctorId: true,
  score: true,
  factors: true,
  explanation: true,
  explainedFor: true,
  doctor: { select: { name: true, specialty: true, doctorClass: true } },
} satisfies Prisma.DoctorPotentialSelect;
type PotentialRow = Prisma.DoctorPotentialGetPayload<{ select: typeof potentialSelect }>;
type Shown = { dto: PotentialDto; item: ExplainItem; explained: boolean };

function toShown(r: PotentialRow): Shown[] {
  const factors = factorsSchema.safeParse(r.factors).data;
  if (!factors) return [];
  const item = { specialty: r.doctor.specialty, score: r.score, factors };
  const explained = r.explainedFor === explainKey(item);
  return [
    {
      item,
      explained,
      dto: {
        doctorId: r.doctorId,
        ...r.doctor,
        score: r.score,
        factors,
        explanation: explained ? (explanationSchema.safeParse(r.explanation).data ?? null) : null,
      },
    },
  ];
}

/** The doctors on the MPO's two cards: the suggested ones and the highest scores. */
async function shownDoctors(territoryId: string, actions: readonly Action[]) {
  // The doctor's territory is read live: a doctor who moved or was removed is not shown.
  const inTerritory = { doctor: { territoryId, deletedAt: null } };
  const [suggested, top] = await Promise.all([
    db.doctorPotential.findMany({
      where: { doctorId: { in: actions.map((a) => a.doctorId) }, ...inTerritory },
      select: potentialSelect,
    }),
    db.doctorPotential.findMany({
      where: inTerritory,
      select: potentialSelect,
      orderBy: [{ score: "desc" }, { doctorId: "asc" }],
      take: TOP,
    }),
  ]);
  return { suggested: suggested.flatMap(toShown), top: top.flatMap(toShown) };
}

/** The signed-in MPO's suggestions and top doctors, in the territory they hold today. */
export async function getNextBest(mpoId: string, now: Date = new Date()): Promise<NextBestDto> {
  const day = dhakaDate(now);
  const territory = await getTerritoryAt(mpoId, now);
  if (!territory) return { territory: null, day, actions: [], top: [], explaining: false };

  const actions = await currentActions(mpoId, territory.id, now);
  const [{ suggested, top }, products] = await Promise.all([
    shownDoctors(territory.id, actions),
    db.product.findMany({
      where: { id: { in: actions.flatMap((a) => a.productId ?? []) }, deletedAt: null },
      select: { id: true, name: true },
    }),
  ]);
  const byDoctor = new Map(suggested.map((s) => [s.dto.doctorId, s.dto]));
  const explaining = aiEnabled() && [...suggested, ...top].some((s) => !s.explained);
  if (explaining) askForExplanations({ mpoId, tenantId: getTenantId() });
  return {
    territory,
    day,
    actions: actions.flatMap((a) => {
      const doctor = byDoctor.get(a.doctorId);
      if (!doctor) return [];
      const product = products.find((p) => p.id === a.productId) ?? null;
      return [{ ...doctor, product, why: a.why, productWhy: product ? a.productWhy : [] }];
    }),
    top: top.map((s) => s.dto),
    explaining,
  };
}

/** Not awaited: the screen never waits for Redis or the LLM. The next visit to it asks again. */
function askForExplanations(data: AiJobData): void {
  Promise.resolve()
    .then(() =>
      aiQueue().add("explain", data, {
        deduplication: { id: data.mpoId, ttl: EXPLAIN_EVERY_MS },
      }),
    )
    .catch((err) => console.error("[ai] could not queue explanations", err));
}

/** Worker: writes the explanations missing on one MPO's cards, in one request. */
export async function explainShown(
  mpoId: string,
  provider: AiProvider,
  now: Date = new Date(),
): Promise<number> {
  const territory = await getTerritoryAt(mpoId, now);
  if (!territory) return 0;
  const actions = await currentActions(mpoId, territory.id, now);
  const { suggested, top } = await shownDoctors(territory.id, actions);
  const missing = [
    ...new Map(
      [...suggested, ...top].filter((s) => !s.explained).map((s) => [s.dto.doctorId, s]),
    ).values(),
  ];
  if (!missing.length) return 0;
  const notes = await provider.explain(missing.map((s) => s.item));
  for (const [i, s] of missing.entries())
    await db.doctorPotential.updateMany({
      where: { doctorId: s.dto.doctorId },
      // A refused note is remembered too, so it is not asked (and paid) for again.
      data: {
        explanation: notes[i] ?? Prisma.DbNull,
        explainedFor: explainKey(s.item),
      },
    });
  return notes.filter(Boolean).length;
}

export async function processExplanations({ tenantId, mpoId }: AiJobData): Promise<void> {
  const provider = getAiProvider();
  if (!provider) return;
  await runWithTenant(tenantId, () => explainShown(mpoId, provider));
}
