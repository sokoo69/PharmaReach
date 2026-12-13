import type { SystemRoleKey } from "@/lib/permissions";
import type { Ids } from "./company";

/**
 * Writes that name a record of another company, in the URL or in the body. `v` = the ids used,
 * `own` = the caller's. With v = own the same request must get a different answer, which proves
 * the refusal came from the id and not from something else in the request.
 */
export type Attack = {
  route: string;
  /** Default: the company admin, who holds every permission. */
  as?: SystemRoleKey;
  what: string;
  params?: (v: Ids, own: Ids) => Record<string, string>;
  body?: (v: Ids, own: Ids) => unknown;
  /** Changes or removes what later controls need: its control runs last. */
  last?: boolean;
};

export const id =
  (key: keyof Ids) =>
  (v: Ids): Record<string, string> => ({ id: String(v[key]) });
export const ownId =
  (key: keyof Ids) =>
  (_v: Ids, own: Ids): Record<string, string> => ({ id: String(own[key]) });

export const fix = (v: Ids) => ({ lat: v.chamber.lat, lng: v.chamber.lng, accuracyM: 10 });
export const note = { note: "Checked by test" };
export const approve = { decision: "APPROVE" };
