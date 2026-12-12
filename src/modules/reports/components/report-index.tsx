import { BarChart3, TrendingUp } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/layout/page-header";
import { REPORT_KEYS } from "../schema";

/** List of reports. */
export async function ReportIndex() {
  const [t, tForecast] = await Promise.all([
    getTranslations("reports"),
    getTranslations("forecast"),
  ]);
  const links = [
    ...REPORT_KEYS.map((k) => ({
      href: `/reports/${k}`,
      Icon: BarChart3,
      name: t(`list.${k}.title`),
      about: t(`list.${k}.description`),
    })),
    {
      href: "/reports/forecast",
      Icon: TrendingUp,
      name: tForecast("title"),
      about: tForecast("description"),
    },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {links.map((l) => (
          <li key={l.href}>
            <Link
              href={l.href}
              className="hover:border-brand-500 flex h-full flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4"
            >
              <span className="flex items-center gap-2 font-medium text-slate-900">
                <l.Icon className="text-brand-600 size-4" aria-hidden />
                {l.name}
              </span>
              <span className="text-sm text-slate-600">{l.about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
