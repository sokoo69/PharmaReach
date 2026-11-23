import { z } from "zod";

export const ORG_NODE_TYPES = ["ZONE", "REGION", "AREA", "TERRITORY", "MARKET"] as const;
export type OrgNodeType = (typeof ORG_NODE_TYPES)[number];

/** Required parent type for each level. A ZONE is a root (no parent). */
export const PARENT_TYPE: Record<OrgNodeType, OrgNodeType | null> = {
  ZONE: null,
  REGION: "ZONE",
  AREA: "REGION",
  TERRITORY: "AREA",
  MARKET: "TERRITORY",
};

/** The type a child of `type` must have; null for MARKET (leaf). */
export function childTypeOf(type: OrgNodeType): OrgNodeType | null {
  return ORG_NODE_TYPES[ORG_NODE_TYPES.indexOf(type) + 1] ?? null;
}

const code = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[A-Za-z0-9_-]+$/, { message: "code_format" })
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(2).max(80);

export const orgNodeCreateSchema = z
  .object({
    type: z.enum(ORG_NODE_TYPES),
    parentId: z.string().min(1).max(40).nullish(),
    code,
    name,
  })
  .refine((v) => (PARENT_TYPE[v.type] === null) === !v.parentId, {
    message: "parent_rule",
    path: ["parentId"],
  });
export type OrgNodeCreateInput = z.input<typeof orgNodeCreateSchema>;
export type OrgNodeCreateData = z.output<typeof orgNodeCreateSchema>;

/** type and parent are fixed: a move must be effective-dated, which this endpoint does not do. */
export const orgNodeUpdateSchema = z.object({ code, name });
export type OrgNodeUpdateInput = z.input<typeof orgNodeUpdateSchema>;
export type OrgNodeUpdateData = z.output<typeof orgNodeUpdateSchema>;

export type OrgNodeDto = {
  id: string;
  type: OrgNodeType;
  parentId: string | null;
  code: string;
  name: string;
};
