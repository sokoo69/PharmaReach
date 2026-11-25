import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ProductList } from "@/modules/mpo/components/product-list";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("orders") };
}

/** Orders tab. Pharmacy ordering arrives with the depot module; for now: offline price list. */
export default async function MpoOrdersPage() {
  const t = await getTranslations("mpo");
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t("ordersSoon")}</p>
      <ProductList />
    </div>
  );
}
