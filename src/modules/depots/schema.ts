import { z } from "zod";
import { isIsoDay } from "@/lib/dates";
import { normalizeBdPhone } from "@/lib/phone";

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

export const optionalPhone = z
  .string()
  .trim()
  .max(20)
  .refine((v) => v === "" || normalizeBdPhone(v) !== null, { message: "invalid_phone" })
  .nullish()
  .transform((v) => (v ? normalizeBdPhone(v) : null));

export const codeSchema = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9_-]+$/, "invalid_code")
  .transform((v) => v.toUpperCase());

export const depotInputSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).default(""),
  phone: optionalPhone,
});
export type DepotInput = z.input<typeof depotInputSchema>;
export type DepotData = z.output<typeof depotInputSchema>;

export const depotAssignSchema = z.object({
  userId: z.string().min(1).max(40),
  startDate: z.string().refine(isIsoDay, { message: "invalid_date" }),
});
export type DepotAssignInput = z.input<typeof depotAssignSchema>;

export type DepotStaff = {
  assignmentId: string;
  user: { id: string; name: string; phone: string | null };
  startDate: string;
  endDate: string | null;
};

export type DepotDto = {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string | null;
  /** Assigned today. */
  staff: DepotStaff[];
  distributorCount: number;
  /** Org units whose pharmacies' orders go to this depot (their whole subtree, unless a lower unit has its own depot). */
  coverage: CoverageNode[];
};

export type CoverageNode = { id: string; code: string; name: string; type: string };

export const coverageInputSchema = z.object({
  nodeIds: z.array(z.string().min(1).max(40)).max(500),
});

export type DepotOptions = {
  users: { id: string; name: string; phone: string | null }[];
  /** Org units a depot can cover, with the depot covering each now (if any). */
  nodes: (CoverageNode & { depotId: string | null })[];
};
