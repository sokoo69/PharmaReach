import type { Metadata } from "next";
import Link from "next/link";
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
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900">{t("myTitle")}</h1>
        {can(user, PERMS.sample.issue) && (
          <Link
            href="/m/samples/count"
            className="text-brand-700 inline-flex h-11 items-center rounded-md px-3 text-sm font-medium hover:underline"
          >
            {t("countLink")}
          </Link>
        )}
      </div>
      <StockView />
    </div>
  );
}
