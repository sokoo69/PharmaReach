import { z } from "zod";
import { listQuerySchema } from "@/lib/pagination";
import { codeSchema, optionalPhone, optionalText } from "@/modules/depots/schema";

export const DISTRIBUTOR_STATUSES = ["ACTIVE", "INACTIVE"] as const;
export type DistributorStatus = (typeof DISTRIBUTOR_STATUSES)[number];

export const distributorInputSchema = z.object({
  code: codeSchema,
  name: z.string().trim().min(2).max(120),
  ownerName: optionalText(120),
  phone: optionalPhone,
  address: z.string().trim().max(300).default(""),
  depotId: z.string().min(1).max(40),
  status: z.enum(DISTRIBUTOR_STATUSES).default("ACTIVE"),
});
export type DistributorInput = z.input<typeof distributorInputSchema>;
export type DistributorData = z.output<typeof distributorInputSchema>;

export const distributorListQuerySchema = listQuerySchema.extend({
  depotId: z.string().max(40).optional(),
  status: z.enum(DISTRIBUTOR_STATUSES).optional(),
});
export type DistributorListQuery = z.output<typeof distributorListQuerySchema>;

export type DistributorDto = {
  id: string;
  code: string;
  name: string;
  ownerName: string | null;
  phone: string | null;
  address: string;
  status: DistributorStatus;
  depot: { id: string; code: string; name: string };
};
