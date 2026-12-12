"use client";

import { Pill } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { dayToDate } from "@/lib/dates";
import { CardShell } from "@/modules/visit-plan/components/visit-plan-card";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetNextBestQuery } from "../api";
import type { DoctorReason, PotentialDto } from "../schema";
import { ScoreBadge, ScoreDetails } from "./score-details";

const POLL_MS = 6000;
/** Explanations are written by the worker; stop looking after this many tries. */
const POLLS = 8;
const CLASS_TONE = { A: "brand", B: "warning", C: "neutral" } as const;

/** MPO home: who to see today and what to present, and the doctors with the highest potential. */
export function NextBestCards() {
  const t = useTranslations("ai");
  const errorMessage = useApiErrorMessage();
  const [polls, setPolls] = useState(0);
  const { data, error, isLoading, fulfilledTimeStamp, refetch } = useGetNextBestQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const waiting = Boolean(data?.explaining) && polls < POLLS;
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => {
      setPolls((n) => n + 1);
      void refetch();
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [waiting, fulfilledTimeStamp, refetch]);

  if (isLoading) return <CardShell title={t("nextTitle")}>{t("loading")}</CardShell>;
  if (error && !data)
    return (
      <CardShell title={t("nextTitle")}>
        <p role="alert" className="text-red-700">
          {errorMessage(error)}
        </p>
      </CardShell>
    );
  if (!data?.territory) return null;
  return (
    <>
      <CardShell title={t("nextTitle")} subtitle={t("nextSubtitle")}>
        {data.actions.length === 0 ? (
          <p className="text-slate-600">{t("nothingToday")}</p>
        ) : (
          <ol className="divide-y divide-slate-100">
            {data.actions.map((a) => (
              <li key={a.doctorId} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                <DoctorLine doctor={a} />
                {a.product && (
                  <div className="bg-brand-50 flex items-start gap-2 rounded-md px-3 py-2">
                    <Pill className="text-brand-700 mt-0.5 size-4 shrink-0" aria-hidden />
                    <div className="min-w-0">
                      <span className="text-brand-900 font-medium">
                        {t("present", { product: a.product.name })}
                      </span>
                      <span className="block text-xs text-slate-600">
                        {a.productWhy.map((w) => t(`productWhy.${w}`)).join(" · ")}
                      </span>
                    </div>
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  {a.why.map((w) => (
                    <Badge key={w.code} tone={w.code === "OVERDUE" ? "danger" : "neutral"}>
                      <Why reason={w} />
                    </Badge>
                  ))}
                </div>
                <ScoreDetails doctor={a} />
              </li>
            ))}
          </ol>
        )}
      </CardShell>
      {data.top.length > 0 && (
        <CardShell title={t("topTitle")} subtitle={t("topSubtitle")}>
          <ol className="divide-y divide-slate-100">
            {data.top.map((d) => (
              <li key={d.doctorId} className="flex flex-col py-3 first:pt-0 last:pb-0">
                <DoctorLine doctor={d} />
                <ScoreDetails doctor={d} />
              </li>
            ))}
          </ol>
          <p className="text-xs text-slate-500">{t("estimate")}</p>
        </CardShell>
      )}
    </>
  );
}

function DoctorLine({ doctor: d }: { doctor: PotentialDto }) {
  return (
    <div className="flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <Badge tone={CLASS_TONE[d.doctorClass]}>{d.doctorClass}</Badge>
          <Link
            href={`/doctors/${d.doctorId}`}
            className="text-brand-700 truncate font-medium hover:underline"
          >
            {d.name}
          </Link>
        </div>
        <span className="mt-0.5 block truncate text-xs text-slate-500">{d.specialty}</span>
      </div>
      <ScoreBadge score={d.score} />
    </div>
  );
}

function Why({ reason }: { reason: DoctorReason }) {
  const t = useTranslations("ai.why");
  const format = useFormatter();
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { day: "numeric", month: "short", timeZone: "UTC" });
  switch (reason.code) {
    case "OVERDUE":
    case "DUE_SOON":
      return t(reason.code, { date: day(reason.date) });
    case "LONG_GAP":
      return t(reason.code, { days: reason.days });
    default:
      return t(reason.code);
  }
}
