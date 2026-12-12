"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Num } from "@/components/ui/num";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListApprovalsQuery } from "../api";
import { STATUS_TONE } from "./tour-plan-editor";

/** Plans routed to me: waiting first (oldest submission first), then recently decided. */
export function ApprovalsList() {
  const t = useTranslations("tourPlans");
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const { data = [], error, isLoading } = useListApprovalsQuery();
  const pending = data.filter((p) => p.status === "SUBMITTED").length;
  const month = (m: string) => dates.monthYear(m);

  return (
    <section className="flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
        {t("toReview")}
        {pending > 0 && (
          <Badge tone="warning">
            <Num value={pending} />
          </Badge>
        )}
      </h2>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !isLoading && data.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t("nothingToReview")}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.map((p) => (
            <li key={p.id}>
              <Link
                href={`/tour-plans/review/${p.id}`}
                className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 hover:bg-slate-50"
              >
                <span className="font-medium text-slate-900">{p.owner}</span>
                <span className="text-sm text-slate-600">{month(p.month)}</span>
                <span className="text-sm text-slate-500">
                  {t("callCount", { count: p.itemCount })}
                </span>
                <span className="ml-auto flex items-center gap-2">
                  <Badge tone={STATUS_TONE[p.status]}>{t(`status.${p.status}`)}</Badge>
                  <ChevronRight className="size-4 text-slate-400" aria-hidden />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
