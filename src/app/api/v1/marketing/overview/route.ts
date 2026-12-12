import { ok, requirePermission } from "@/lib/api";
import { PERMS } from "@/lib/permissions";
import { marketingQuerySchema } from "@/modules/marketing/schema";
import { marketingOverview } from "@/modules/marketing/service";

/** Product manager view: focus products, literature and samples for a month, company-wide. */
export const GET = requirePermission(
  [PERMS.product.read, PERMS.sample.read, PERMS.org.national],
  async (req) => {
    const { month } = marketingQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
    return ok(await marketingOverview(month));
  },
);
