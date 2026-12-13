import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { listQuerySchema } from "@/lib/pagination";

const isoDate = z.string().refine(isIsoDay, { message: "invalid_date" });

export const auditQuerySchema = listQuerySchema
  .extend({
    actorId: z.string().min(1).max(40).optional(),
    entity: z.string().min(1).max(40).optional(),
    /** Inclusive dates in Asia/Dhaka, YYYY-MM-DD. */
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "from_after_to", path: ["to"] });
export type AuditQuery = z.output<typeof auditQuerySchema>;

export type AuditEntryDto = {
  id: string;
  createdAt: string;
  action: string;
  entity: string;
  entityId: string;
  actor: { id: string; name: string; email: string | null } | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
};

export type AuditFacets = {
  actors: { id: string; name: string }[];
  entities: string[];
};
