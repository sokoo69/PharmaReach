import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { StockView } from "@/modules/samples/components/stock-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("samples"))("myTitle") };
}

/** The MPO's own sample stock. */
export default async function MySamplesPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("samples")]);
  if (!can(user, PERMS.sample.read)) return <Forbidden />;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-slate-900">{t("myTitle")}</h1>
      <StockView />
    </div>
  );
}
