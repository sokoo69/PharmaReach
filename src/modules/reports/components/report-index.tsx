import { BarChart3 } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { REPORT_KEYS } from "../schema";

/** List of reports. */
export async function ReportIndex() {
  const t = await getTranslations("reports");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {REPORT_KEYS.map((k) => (
          <li key={k}>
            <Link
              href={`/reports/${k}`}
              className="hover:border-brand-500 flex h-full flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4"
            >
              <span className="flex items-center gap-2 font-medium text-slate-900">
                <BarChart3 className="text-brand-600 size-4" aria-hidden />
                {t(`list.${k}.title`)}
              </span>
              <span className="text-sm text-slate-600">{t(`list.${k}.description`)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
