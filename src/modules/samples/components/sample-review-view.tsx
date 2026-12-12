"use client";

import { AlertTriangle, PackageSearch } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { cn } from "@/lib/cn";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import {
  useDecideCountMutation,
  useListCountsToReviewQuery,
  useListSampleAlertsQuery,
  useResolveSampleAlertMutation,
} from "../api";
import type { SampleAlertDto, SampleAlertStatus, SampleCountDto } from "../schema";
import { COUNT_TONE, Diff, useSampleErrorMessage } from "./count-screen";

type Tab = "alerts" | "counts";

/** Managers: sample misuse alerts for their MPOs, and monthly counts waiting for approval. */
export function SampleReviewView() {
  const t = useTranslations("sampleReview");
  const [tab, setTab] = useState<Tab>("alerts");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div role="tablist" aria-label={t("title")} className="flex gap-1 border-b border-slate-200">
        {(["alerts", "counts"] as const).map((k) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cn(
              "-mb-px h-11 border-b-2 px-4 text-sm font-medium",
              tab === k
                ? "border-brand-600 text-brand-700"
                : "border-transparent text-slate-600 hover:text-slate-900",
            )}
          >
            {t(`tabs.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel">{tab === "alerts" ? <AlertsTab /> : <CountsTab />}</div>
    </div>
  );
}

function useMonthLabel() {
  const dates = useDates();
  return (m: string) => dates.monthYear(m);
}

function AlertsTab() {
  const t = useTranslations("sampleReview");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [status, setStatus] = useState<SampleAlertStatus>("OPEN");
  const { data, error } = useListSampleAlertsQuery(status);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex gap-2">
        {(["OPEN", "RESOLVED"] as const).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? "primary" : "secondary"}
            onClick={() => setStatus(s)}
            aria-pressed={status === s}
          >
            {t(`alertStatus.${s}`)}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : data.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t(status === "OPEN" ? "noOpenAlerts" : "noResolvedAlerts")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((a) => (
            <AlertCard key={a.id} alert={a} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AlertCard({ alert: a }: { alert: SampleAlertDto }) {
  const t = useTranslations("sampleReview");
  const format = useFormatter();
  const monthLabel = useMonthLabel();
  const errorMessage = useSampleErrorMessage();
  const [resolve, { isLoading, error }] = useResolveSampleAlertMutation();
  const [note, setNote] = useState("");
  const Icon = a.kind === "DOCTOR_EXCESS" ? AlertTriangle : PackageSearch;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <Icon className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">{t(`kinds.${a.kind}`)}</p>
          <p className="text-slate-700">
            {a.kind === "DOCTOR_EXCESS"
              ? t("doctorExcess", {
                  doctor: a.doctor?.name ?? "",
                  qty: a.qty,
                  threshold: a.threshold,
                  mpo: a.mpo.name,
                })
              : t("stockMismatch", { mpo: a.mpo.name, qty: a.qty, threshold: a.threshold })}
          </p>
          <p className="text-xs text-slate-500">
            {monthLabel(a.month)} ·{" "}
            {format.dateTime(new Date(a.updatedAt), { dateStyle: "medium", timeStyle: "short" })}
          </p>
        </div>
        {a.doctor && (
          <Link href={`/doctors/${a.doctor.id}`} className="text-brand-700 text-sm hover:underline">
            {t("openDoctor")}
          </Link>
        )}
      </div>
      {a.resolved ? (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-700">
          {t("resolvedBy", {
            name: a.resolved.by,
            date: format.dateTime(new Date(a.resolved.at), { dateStyle: "medium" }),
          })}
          {a.resolved.note && ` — “${a.resolved.note}”`}
        </p>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            await resolve({ id: a.id, note });
          }}
        >
          <label className="flex min-w-48 flex-1 flex-col gap-1">
            <span className="text-xs text-slate-600">{t("resolveNote")}</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="h-10 rounded-md border border-slate-300 px-3 text-sm"
            />
          </label>
          <Button type="submit" size="md" variant="secondary" loading={isLoading}>
            {t("resolve")}
          </Button>
          {error && (
            <p role="alert" className="w-full text-sm text-red-700">
              {errorMessage(error)}
            </p>
          )}
        </form>
      )}
    </li>
  );
}

function CountsTab() {
  const t = useTranslations("sampleReview");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useListCountsToReviewQuery();
  if (error)
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  if (!data) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  if (!data.length)
    return (
      <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
        {t("noCounts")}
      </p>
    );
  return (
    <ul className="flex flex-col gap-3">
      {data.map((c) => (
        <CountCard key={c.id} count={c} />
      ))}
    </ul>
  );
}

function CountCard({ count: c }: { count: SampleCountDto }) {
  const t = useTranslations("sampleReview");
  const tCount = useTranslations("sampleCount");
  const format = useFormatter();
  const monthLabel = useMonthLabel();
  const errorMessage = useSampleErrorMessage();
  const [decide, { isLoading, error, originalArgs }] = useDecideCountMutation();
  const [note, setNote] = useState("");
  const pending = c.status === "SUBMITTED";
  const busy = (d: "APPROVE" | "REJECT") => isLoading && originalArgs?.body.decision === d;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 font-medium text-slate-900">
          {t("countOf", { mpo: c.mpo.name, month: monthLabel(c.month) })}
        </p>
        <Badge tone={COUNT_TONE[c.status]}>{tCount(`status.${c.status}`)}</Badge>
      </div>
      <p className="text-xs text-slate-500">
        {t("submittedAt", {
          date: format.dateTime(new Date(c.submittedAt), {
            dateStyle: "medium",
            timeStyle: "short",
          }),
        })}
        {" · "}
        {c.mismatch ? tCount("offBy", { count: c.mismatch }) : tCount("matches")}
      </p>
      {c.note && <p className="rounded-md bg-slate-50 px-3 py-2 text-slate-700">“{c.note}”</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-left">
          <thead className="text-xs text-slate-500">
            <tr>
              <th className="py-1 pr-3 font-medium">{t("product")}</th>
              <th className="py-1 pr-3 font-medium">{t("batch")}</th>
              <th className="py-1 pr-3 text-right font-medium">{t("system")}</th>
              <th className="py-1 pr-3 text-right font-medium">{t("counted")}</th>
              <th className="py-1 text-right font-medium">{t("difference")}</th>
            </tr>
          </thead>
          <tbody>
            {c.lines.map((l) => (
              <tr key={l.batch.id} className="border-t border-slate-100">
                <td className="py-1 pr-3">{l.product.name}</td>
                <td className="py-1 pr-3">{l.batch.batchNo}</td>
                <td className="py-1 pr-3 text-right tabular-nums">
                  <Num value={l.systemQty} />
                </td>
                <td className="py-1 pr-3 text-right tabular-nums">
                  <Num value={l.countedQty} />
                </td>
                <td className="py-1 text-right">
                  <Diff n={l.diff} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pending ? (
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex min-w-48 flex-1 flex-col gap-1">
            <span className="text-xs text-slate-600">{t("decisionNote")}</span>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              className="h-10 rounded-md border border-slate-300 px-3 text-sm"
            />
          </label>
          <Button
            variant="danger"
            loading={busy("REJECT")}
            disabled={isLoading}
            onClick={() => decide({ id: c.id, body: { decision: "REJECT", note } })}
          >
            {t("reject")}
          </Button>
          <Button
            loading={busy("APPROVE")}
            disabled={isLoading}
            onClick={() => decide({ id: c.id, body: { decision: "APPROVE", note } })}
          >
            {c.mismatch ? t("approveAdjust") : t("approve")}
          </Button>
          {error && (
            <p role="alert" className="w-full text-sm text-red-700">
              {errorMessage(error)}
            </p>
          )}
        </div>
      ) : (
        c.decisionNote && <p className="text-slate-600">“{c.decisionNote}”</p>
      )}
    </li>
  );
}
