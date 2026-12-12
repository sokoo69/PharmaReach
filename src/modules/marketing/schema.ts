import { z } from "zod";

export const marketingQuerySchema = z.object({
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "invalid_month"),
});

export type MarketingProduct = {
  id: string;
  code: string;
  name: string;
  isFocus: boolean;
  literatureUrl: string | null;
  /** Full detailings on doctor visits this month (reminder mentions not counted). */
  detailed: number;
  /** Different doctors it was detailed to. */
  doctors: number;
  /** Positive responses as a share of the visits where a response was noted; null = none noted. */
  positivePct: number | null;
  /** Secondary sales: delivered orders, by order day. */
  soldQty: number;
  soldValue: string;
};

export type SampleOverviewRow = {
  productId: string;
  code: string;
  name: string;
  isFocus: boolean;
  /** Units allocated for the month and to how many MPOs. */
  allocated: number;
  mpos: number;
  /** Units given to doctors this month. */
  issued: number;
  /** Units with MPOs now (all months). */
  held: number;
  /** Central stock that can still be allocated (expired batches left out). */
  available: number;
  /** Central stock stuck in expired batches. */
  expired: number;
};

export type MarketingOverview = {
  month: string;
  products: MarketingProduct[];
  samples: SampleOverviewRow[];
};
