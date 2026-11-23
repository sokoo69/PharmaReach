import { getTranslations } from "next-intl/server";
import { requirePermission } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { PERMS } from "@/lib/permissions";
import { productListQuerySchema } from "@/modules/products/schema";
import { exportProducts } from "@/modules/products/service";

/** CSV of every product matching the list filters (q, focus). Headers follow the user's locale. */
export const GET = requirePermission(PERMS.product.read, async (req) => {
  const query = productListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const [products, t] = await Promise.all([exportProducts(query), getTranslations("productsPage")]);
  const csv = toCsv([
    [t("code"), t("name"), t("price"), t("focus"), t("literatureUrl")],
    ...products.map((p) => [
      p.code,
      p.name,
      p.price,
      p.isFocus ? t("yes") : t("no"),
      p.literatureUrl ?? "",
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="products.csv"',
      "Cache-Control": "no-store",
    },
  });
});
