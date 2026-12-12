import { z } from "zod";
import { checkInSchema, checkOutSchema, reportSchema } from "@/modules/dcr/schema";
import { orderInputSchema } from "@/modules/orders/schema";

/**
 * One queued write. opId: unique per write (idempotency key). at: device time it happened.
 * Later writes about a visit refer to it by the check-in's clientUuid (visit), so a visit made
 * offline needs no server id.
 */
const base = { opId: z.uuid(), at: z.iso.datetime({ offset: true }) };
const visit = z.uuid();

export const syncOpSchema = z.discriminatedUnion("type", [
  z.object({ ...base, type: z.literal("dcr.check_in"), payload: checkInSchema }),
  z.object({
    ...base,
    type: z.literal("dcr.report"),
    payload: z.object({ visit }).and(reportSchema),
  }),
  /** The image itself travels as multipart field `file:<opId>`. */
  z.object({
    ...base,
    type: z.literal("dcr.photo"),
    // An odd file time is dropped: it must never cost the MPO the photo.
    payload: z.object({
      visit,
      fileAt: z.iso.datetime({ offset: true }).optional().catch(undefined),
    }),
  }),
  z.object({
    ...base,
    type: z.literal("dcr.check_out"),
    payload: z.object({ visit }).and(checkOutSchema),
  }),
  /** A pharmacy order; payload.clientUuid makes a resend a no-op. */
  z.object({ ...base, type: z.literal("order.create"), payload: orderInputSchema }),
]);
export type SyncOpInput = z.input<typeof syncOpSchema>;
export type SyncOp = z.output<typeof syncOpSchema>;
export type SyncOpType = SyncOp["type"];

export const MAX_OPS_PER_BATCH = 50;
export const syncBatchSchema = z.object({
  ops: z.array(syncOpSchema).min(1).max(MAX_OPS_PER_BATCH),
});

/**
 * applied: done now. duplicate: done before (same opId) — success for the client.
 * conflict: a rule rejected it for good; shown in the conflict list. retry: try again later.
 */
export type SyncOpResult =
  | { opId: string; status: "applied" | "duplicate"; result?: Record<string, unknown> }
  | { opId: string; status: "conflict"; code: string; message: string }
  | { opId: string; status: "retry"; code: string };

export type SyncResponse = { results: SyncOpResult[] };
