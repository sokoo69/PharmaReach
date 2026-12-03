"use client";

import { useMemo } from "react";
import type { OutboxLabel, OutboxRecord } from "@/lib/offline/outbox";
import { useOutbox } from "@/lib/offline/queue-hooks";
import { useGetTodayVisitsQuery } from "../api";
import type { VisitDto } from "../schema";

/** A visit as the phone knows it: from the server, from the write queue, or both. */
export type LocalVisit = {
  /** The check-in's clientUuid: the key every queued write uses. */
  visit: string;
  serverId: string | null;
  label: OutboxLabel;
  checkInAt: string;
  checkOutAt: string | null;
  planItemId: string | null;
  /** Writes for it are still waiting to sync. */
  pending: boolean;
  /** One of its writes was refused (see the sync screen). */
  conflict: boolean;
  server: VisitDto | null;
  /** Records of this visit in the queue, oldest first. */
  queued: OutboxRecord[];
};

/**
 * Today's visits: the server's list (kept from the last successful fetch while offline) merged
 * with writes still in the queue, so a visit made offline shows up immediately.
 */
export function useVisits(userId: string) {
  const { data: today } = useGetTodayVisitsQuery();
  const outbox = useOutbox(userId);

  return useMemo(() => {
    const byVisit = new Map<string, OutboxRecord[]>();
    for (const r of outbox) byVisit.set(r.visit, [...(byVisit.get(r.visit) ?? []), r]);
    const of = (visit: string, type: OutboxRecord["op"]["type"]) =>
      (byVisit.get(visit) ?? []).filter((r) => r.op.type === type);

    const visits: LocalVisit[] = (today?.visits ?? []).map((v) => {
      const queued = byVisit.get(v.clientUuid) ?? [];
      return {
        visit: v.clientUuid,
        serverId: v.id,
        label: {
          kind: v.target.kind,
          targetId: v.target.id,
          name: v.target.name,
          place: v.target.place,
        },
        checkInAt: v.checkInAt,
        checkOutAt: v.checkOutAt ?? of(v.clientUuid, "dcr.check_out")[0]?.op.at ?? null,
        planItemId: v.planItemId,
        pending: queued.some((r) => r.status === "pending"),
        conflict: queued.some((r) => r.status === "conflict"),
        server: v,
        queued,
      };
    });
    const known = new Set(visits.map((v) => v.visit));
    for (const r of outbox) {
      if (r.op.type !== "dcr.check_in" || known.has(r.visit)) continue;
      const queued = byVisit.get(r.visit) ?? [];
      visits.unshift({
        visit: r.visit,
        serverId: null,
        label: r.label,
        checkInAt: r.op.at,
        checkOutAt: of(r.visit, "dcr.check_out")[0]?.op.at ?? null,
        planItemId: r.op.payload.planItemId ?? null,
        pending: r.status === "pending",
        conflict: queued.some((q) => q.status === "conflict"),
        server: null,
        queued,
      });
    }
    const open = visits.find((v) => !v.checkOutAt && !(v.conflict && !v.serverId)) ?? null;
    const visitedPlanItems = new Set(
      visits.map((v) => v.planItemId).filter((x): x is string => Boolean(x)),
    );
    return { visits, open, visitedPlanItems };
  }, [today, outbox]);
}
