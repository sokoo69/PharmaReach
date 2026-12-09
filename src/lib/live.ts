import type { Redis } from "ioredis";
import { getRedis } from "./redis";

/**
 * Live events for manager dashboards (server-sent events). Publishers fire and forget over Redis
 * pub/sub so every app instance hears them; each process keeps ONE subscriber connection and fans
 * messages out to its open SSE streams. Events carry ids only: each stream re-checks scope.
 */
export type LiveEvent = {
  type: "dcr.check_in" | "dcr.check_out";
  mpoId: string;
  dcrId: string;
  at: string;
};

type Listener = (event: LiveEvent) => void;

const channel = (tenantId: string) => `live:${tenantId}`;

const g = globalThis as unknown as {
  liveSub?: Redis;
  liveListeners?: Map<string, Set<Listener>>;
};

function listeners(): Map<string, Set<Listener>> {
  if (!g.liveListeners) g.liveListeners = new Map();
  return g.liveListeners;
}

function subscriber(): Redis {
  if (!g.liveSub) {
    // A connection in subscriber mode cannot run other commands: use a dedicated one.
    const sub = getRedis().duplicate();
    sub.on("error", (err: Error) => console.error("[live]", err.message));
    sub.on("message", (ch: string, raw: string) => {
      const set = listeners().get(ch);
      if (!set?.size) return;
      let event: LiveEvent;
      try {
        event = JSON.parse(raw) as LiveEvent;
      } catch {
        return;
      }
      for (const fn of set) fn(event);
    });
    g.liveSub = sub;
  }
  return g.liveSub;
}

/** Never throws: a dashboard update must not fail the visit that caused it. */
export async function publishLive(tenantId: string, event: LiveEvent): Promise<void> {
  try {
    await getRedis().publish(channel(tenantId), JSON.stringify(event));
  } catch (err) {
    console.error("[live] publish failed", (err as Error).message);
  }
}

/** Listen to one tenant's events; returns the unsubscribe function. */
export function subscribeLive(tenantId: string, fn: Listener): () => void {
  const ch = channel(tenantId);
  const map = listeners();
  let set = map.get(ch);
  if (!set) {
    set = new Set();
    map.set(ch, set);
    subscriber()
      .subscribe(ch)
      .catch((err: Error) => console.error("[live] subscribe failed", err.message));
  }
  set.add(fn);
  return () => {
    const current = map.get(ch);
    if (!current) return;
    current.delete(fn);
    if (current.size === 0) {
      map.delete(ch);
      subscriber()
        .unsubscribe(ch)
        .catch(() => undefined);
    }
  };
}
