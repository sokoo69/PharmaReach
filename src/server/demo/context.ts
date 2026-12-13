import type { SessionUser } from "@/lib/api";
import { addDays, dhakaDate, dhakaDayStart } from "@/lib/dates";
import type { SystemRoleKey } from "@/lib/permissions";

/** Everything later steps of the demo company need from earlier ones. */
export type DemoContext = {
  tenantId: string;
  now: Date;
  today: string;
  /** How far back the history goes. */
  months: number;
  random: () => number;
  users: DemoUser[];
  territories: DemoTerritory[];
  nodeId: Record<string, string>;
  products: { id: string; code: string; price: string }[];
  batches: { id: string; productId: string }[];
  depots: { id: string; code: string; distributorId: string; managerId: string }[];
};

export type DemoUser = { id: string; name: string; email: string; role: SystemRoleKey };
export type DemoTerritory = {
  id: string;
  code: string;
  areaCode: string;
  mpoId: string;
  depotIndex: number;
  center: { lat: number; lng: number };
  doctors: {
    id: string;
    doctorClass: "A" | "B" | "C";
    chamber: { id: string; lat: number; lng: number };
  }[];
  pharmacies: { id: string; lat: number; lng: number }[];
};

export const DEMO_META = { ip: "127.0.0.1", userAgent: "demo-seed" };

/** Same numbers on every run, so screenshots and tests do not jump around (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export const between = (ctx: DemoContext, min: number, max: number): number =>
  min + Math.floor(ctx.random() * (max - min + 1));
export const pick = <T>(ctx: DemoContext, list: readonly T[]): T =>
  list[Math.floor(ctx.random() * list.length)];

/** A moment on a Dhaka day. */
export const at = (day: string, hour: number, minute = 0): Date =>
  new Date(dhakaDayStart(day).getTime() + (hour * 60 + minute) * 60_000);

/** Fridays are the weekly day off. */
export const isWorkday = (day: string): boolean => new Date(`${day}T00:00:00Z`).getUTCDay() !== 5;

/** Days from `back` days ago up to today, oldest first. */
export const recentDays = (ctx: DemoContext, back: number): string[] =>
  Array.from({ length: back + 1 }, (_, i) => addDays(ctx.today, i - back));

/** "YYYY-MM", n months from the current one. */
export function monthOf(ctx: DemoContext, n: number): string {
  const [y, m] = ctx.today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}

/** Run as this person, with the permissions of their role (services check who does what). */
export function actorOf(
  ctx: DemoContext,
  user: DemoUser,
  permissions: readonly string[],
): SessionUser {
  return {
    id: user.id,
    name: user.name,
    tenantId: ctx.tenantId,
    permissions: [...permissions],
    roleIds: [],
    isSuperAdmin: false,
  } as unknown as SessionUser;
}

export const newContext = (tenantId: string, months: number, now = new Date()): DemoContext => ({
  tenantId,
  now,
  today: dhakaDate(now),
  months,
  random: seededRandom(20_261),
  users: [],
  territories: [],
  nodeId: {},
  products: [],
  batches: [],
  depots: [],
});
