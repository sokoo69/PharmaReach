"use client";

import { Check } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayToDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useGetMyCountQuery, useSubmitCountMutation } from "../api";
import type { MyCountScreen, SampleCountStatus } from "../schema";

export const COUNT_TONE: Record<SampleCountStatus, "warning" | "brand" | "danger"> = {
  SUBMITTED: "warning",
  APPROVED: "brand",
  REJECTED: "danger",
};

const REASONS = [
  "count_incomplete",
  "unknown_batch",
  "count_approved",
  "no_approver",
  "no_unit",
  "not_pending",
  "not_open",
] as const;

/** Error text for count and alert actions: a known reason when there is one, else the generic one. */
export function useSampleErrorMessage() {
  const t = useTranslations("sampleCount.errors");
  const generic = useApiErrorMessage();
  return (error: unknown) => {
    const reason = isApiQueryError(error)
      ? (error.data as { details?: { reason?: string } }).details?.reason
      : undefined;
    const known = REASONS.find((r) => r === reason);
    return known ? t(known) : generic(error);
  };
}

/** Difference text with a sign: +2, −3, 0. */
export const signed = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** The MPO counts the samples in hand once a month; the Area Manager approves the difference. */
export function CountScreen() {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetMyCountQuery();
  if (error)
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  if (!data) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  return <CountForm key={`${data.count?.id ?? "new"}-${data.count?.status ?? ""}`} data={data} />;
}

function CountForm({ data }: { data: MyCountScreen }) {
  const t = useTranslations("sampleCount");
  const format = useFormatter();
  const errorMessage = useSampleErrorMessage();
  const [submit, { isLoading, error }] = useSubmitCountMutation();
  const previous = new Map(data.count?.lines.map((l) => [l.batch.id, l.countedQty]) ?? []);
  const [counted, setCounted] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      data.held.map((h) => [
        h.batch.id,
        previous.has(h.batch.id) ? String(previous.get(h.batch.id)) : "",
      ]),
    ),
  );
  const [note, setNote] = useState(data.count?.note ?? "");
  const [sent, setSent] = useState(false);
  const locked = data.count?.status === "APPROVED";
  const monthLabel = format.dateTime(dayToDate(`${data.month}-01`), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const value = (id: string) => {
    const v = counted[id]?.trim() ?? "";
    return /^\d+$/.test(v) ? Number(v) : null;
  };
  const complete = data.held.every((h) => value(h.batch.id) !== null);
  const totalDiff = data.held.reduce(
    (n, h) => n + Math.abs((value(h.batch.id) ?? h.qty) - h.qty),
    0,
  );

  // An approved count shows what was recorded (stock has moved since).
  if (locked && data.count) {
    return (
      <div className="flex flex-col gap-3">
        <Header month={monthLabel} status="APPROVED" />
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
          {data.count.lines.map((l) => (
            <li key={l.batch.id} className="flex items-center gap-3 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{l.product.name}</p>
                <p className="text-xs text-slate-500">
                  {t("systemCounted", {
                    batch: l.batch.batchNo,
                    system: l.systemQty,
                    counted: l.countedQty,
                  })}
                </p>
              </div>
              <Diff n={l.diff} />
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!complete) return;
        const res = await submit({
          lines: data.held.map((h) => ({ batchId: h.batch.id, counted: value(h.batch.id)! })),
          note: note.trim() || null,
        });
        if ("data" in res) setSent(true);
      }}
    >
      <Header month={monthLabel} status={data.count?.status ?? null} />
      {data.count?.status === "REJECTED" && data.count.decisionNote && (
        <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t("rejectedNote", { note: data.count.decisionNote })}
        </p>
      )}
      {data.held.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t("nothingHeld")}
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.held.map((h) => {
            const v = value(h.batch.id);
            return (
              <li key={h.batch.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{h.product.name}</p>
                  <p className="text-xs text-slate-500">
                    {t("batchSystem", { batch: h.batch.batchNo, system: h.qty })}
                  </p>
                </div>
                {v !== null && <Diff n={v - h.qty} />}
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  aria-label={t("countedFor", { product: h.product.name, batch: h.batch.batchNo })}
                  value={counted[h.batch.id] ?? ""}
                  onChange={(e) => {
                    setSent(false);
                    setCounted((c) => ({ ...c, [h.batch.id]: e.target.value }));
                  }}
                  className="h-12 w-20 rounded-md border border-slate-300 px-2 text-right text-base"
                />
              </li>
            );
          })}
        </ul>
      )}
      {complete && data.held.length > 0 && (
        <p className={cn("text-sm", totalDiff ? "text-amber-800" : "text-slate-600")}>
          {totalDiff ? t("offBy", { count: totalDiff }) : t("matches")}
        </p>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="font-medium text-slate-900">{t("note")}</span>
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
          rows={2}
          placeholder={t("notePlaceholder")}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <div className="flex items-center gap-3">
        <Button
          type="submit"
          size="lg"
          loading={isLoading}
          disabled={!complete || data.held.length === 0}
        >
          {data.count ? t("resubmit") : t("submit")}
        </Button>
        {sent && (
          <span role="status" className="text-brand-700 inline-flex items-center gap-1 text-sm">
            <Check className="size-4" aria-hidden />
            {t("sent", { name: data.count?.approver.name ?? "" })}
          </span>
        )}
      </div>
    </form>
  );
}

function Header({ month, status }: { month: string; status: SampleCountStatus | null }) {
  const t = useTranslations("sampleCount");
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-slate-600">{t("intro", { month })}</p>
      {status && <Badge tone={COUNT_TONE[status]}>{t(`status.${status}`)}</Badge>}
    </div>
  );
}

export function Diff({ n }: { n: number }) {
  return (
    <span
      className={cn(
        "w-12 text-right font-semibold tabular-nums",
        n === 0 ? "text-slate-500" : n < 0 ? "text-red-700" : "text-amber-700",
      )}
    >
      {signed(n)}
    </span>
  );
}
