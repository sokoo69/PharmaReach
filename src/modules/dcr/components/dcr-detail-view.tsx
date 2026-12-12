"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { VisitRiskSection } from "@/modules/visit-risk/components/visit-risk-section";
import { useGetDcrQuery } from "../api";
import { CallCard } from "./call-card";

/** One visit report. Out-of-scope ids come back NOT_FOUND from the server. */
export function DcrDetailView({ id, canReview }: { id: string; canReview: boolean }) {
  const t = useTranslations("dcrList");
  const tCommon = useTranslations("common");
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetDcrQuery(id);
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <Link
        href="/dcr"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <>
          <PageHeader
            title={t("detailTitle")}
            subtitle={`${data.mpo.name} · ${dates.fullDay(dhakaDate(new Date(data.checkInAt)))}`}
          />
          {canReview && <VisitRiskSection dcrId={id} />}
          <CallCard call={data} />
        </>
      )}
    </div>
  );
}
