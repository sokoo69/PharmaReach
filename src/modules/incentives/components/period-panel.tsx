"use client";

import { Calculator, Lock, LockOpen } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  useCalculateIncentivesMutation,
  useFreezeIncentivePeriodMutation,
  useGetIncentivePeriodQuery,
  useListIncentiveDisputesQuery,
  useReopenIncentivePeriodMutation,
  useResolveIncentiveDisputeMutation,
} from "../api";
import type { DisputeDto, DisputeStatus } from "../schema";
import { useMoney } from "./breakdown";
import { ErrorNote, NoteDialog } from "./note-dialog";

const DISPUTE_TONE: Record<DisputeStatus, "warning" | "brand" | "danger"> = {
  OPEN: "warning",
  RESOLVED: "brand",
  REJECTED: "danger",
};

type Dialog = "recalculate" | "reopen" | { dispute: DisputeDto; decision: "RESOLVE" | "REJECT" };

/** Managers: period status, calculate / recalculate (with reason), freeze, reopen, run trail, disputes. */
export function PeriodPanel({
  month,
  hasRule,
  canApprove,
}: {
  month: string;
  hasRule: boolean;
  canApprove: boolean;
}) {
  const t = useTranslations("incentives.period");
  const tI = useTranslations("incentives");
  const format = useFormatter();
  const money = useMoney();
  const { data: period } = useGetIncentivePeriodQuery(month);
  const { data: disputes } = useListIncentiveDisputesQuery({ month });
  const [calculate, calc] = useCalculateIncentivesMutation();
  const [freeze, freezing] = useFreezeIncentivePeriodMutation();
  const [reopen, reopening] = useReopenIncentivePeriodMutation();
  const [resolve, resolving] = useResolveIncentiveDisputeMutation();
  const [dialog, setDialog] = useState<Dialog | null>(null);
  if (!period) return null;
  const frozen = period.status === "FROZEN";
  const calculated = period.runs.length > 0;
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });

  const onCalculate = () => {
    if (calculated) return setDialog("recalculate");
    if (window.confirm(tI("calculateConfirm"))) void calculate({ month });
  };

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-sm font-semibold text-slate-900">{t("title")}</h2>
        <Badge tone={frozen ? "neutral" : "brand"}>{t(`status.${period.status}`)}</Badge>
        {period.paid && <Badge tone="brand">{t("paid")}</Badge>}
        {period.openDisputes > 0 && (
          <Badge tone="warning">{t("openDisputes", { count: period.openDisputes })}</Badge>
        )}
        <span className="flex-1 text-xs text-slate-500">
          {frozen && period.frozenBy && period.frozenAt
            ? t("frozenLine", { name: period.frozenBy, when: when(period.frozenAt) })
            : period.reopenedBy && period.reopenedAt
              ? t("reopenedLine", {
                  name: period.reopenedBy,
                  when: when(period.reopenedAt),
                  reason: period.reopenReason ?? "",
                })
              : null}
        </span>
        <Button
          size="sm"
          loading={calc.isLoading}
          disabled={!hasRule || frozen}
          onClick={onCalculate}
        >
          <Calculator className="size-4" aria-hidden />
          {calculated ? t("recalculate") : tI("calculate")}
        </Button>
        {!frozen && (
          <Button
            size="sm"
            variant="secondary"
            loading={freezing.isLoading}
            onClick={() => {
              if (window.confirm(t("freezeConfirm"))) void freeze(month);
            }}
          >
            <Lock className="size-4" aria-hidden />
            {t("freeze")}
          </Button>
        )}
        {frozen && canApprove && !period.paid && (
          <Button size="sm" variant="secondary" onClick={() => setDialog("reopen")}>
            <LockOpen className="size-4" aria-hidden />
            {t("reopen")}
          </Button>
        )}
      </div>
      {frozen && <p className="text-xs text-slate-600">{t("frozenHint")}</p>}
      {period.paid && (
        <p className="text-xs text-slate-600">
          {t("paidLine", {
            name: period.paid.by,
            when: when(`${period.paid.on}T00:00:00+06:00`),
            reference: period.paid.reference,
          })}
        </p>
      )}
      {calc.isSuccess && calc.data && (
        <p role="status" className="bg-brand-50 text-brand-700 rounded-md px-3 py-2 text-sm">
          {tI("calculatedDone", { count: calc.data.count, total: money(calc.data.total) })}{" "}
          {t("changedCount", { count: calc.data.changed })}
        </p>
      )}
      <ErrorNote error={calc.error ?? freezing.error} />

      <div>
        <h3 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t("runs")}
        </h3>
        {period.runs.length === 0 ? (
          <p className="text-sm text-slate-500">{t("noRuns")}</p>
        ) : (
          <ol className="flex flex-col gap-1 text-sm">
            {period.runs.map((r) => (
              <li key={r.id} className="text-slate-700">
                <span className="tabular-nums">
                  {format.dateTime(new Date(r.createdAt), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}
                </span>
                {" · "}
                {t("runLine", {
                  name: r.runBy,
                  people: r.people,
                  changed: r.changed,
                  total: money(r.total),
                  threshold: Number(r.thresholdPct),
                  rate: Number(r.ratePct),
                })}
                {r.reason && <span className="text-slate-500"> — {r.reason}</span>}
              </li>
            ))}
          </ol>
        )}
      </div>

      <div>
        <h3 className="mb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">
          {t("disputes")}
        </h3>
        {!disputes || disputes.length === 0 ? (
          <p className="text-sm text-slate-500">{t("noDisputes")}</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
            {disputes.map((d) => (
              <li key={d.id} className="flex flex-col gap-1 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium text-slate-900">{d.mpo.name}</span>
                  <span className="text-slate-500 tabular-nums">{money(d.amount)}</span>
                  <Badge tone={DISPUTE_TONE[d.status]}>{t(`disputeStatus.${d.status}`)}</Badge>
                  <span className="flex-1" />
                  {d.status === "OPEN" && (
                    <>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setDialog({ dispute: d, decision: "RESOLVE" })}
                      >
                        {t("resolve")}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDialog({ dispute: d, decision: "REJECT" })}
                      >
                        {t("rejectDispute")}
                      </Button>
                    </>
                  )}
                </div>
                <p className="text-slate-700">{d.reason}</p>
                {d.resolutionNote && (
                  <p className="text-xs text-slate-500">
                    {t("resolvedLine", {
                      name: d.resolvedBy ?? "",
                      note: d.resolutionNote,
                    })}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {dialog === "recalculate" && (
        <NoteDialog
          title={t("recalculate")}
          intro={<p className="text-slate-600">{t("recalculateHelp")}</p>}
          label={t("reason")}
          submitLabel={t("recalculate")}
          minLength={5}
          loading={calc.isLoading}
          error={calc.error}
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => {
            const res = await calculate({ month, reason });
            if (!("error" in res)) setDialog(null);
          }}
        />
      )}
      {dialog === "reopen" && (
        <NoteDialog
          title={t("reopen")}
          intro={<p className="text-slate-600">{t("reopenHelp")}</p>}
          label={t("reason")}
          submitLabel={t("reopen")}
          minLength={5}
          loading={reopening.isLoading}
          error={reopening.error}
          onClose={() => setDialog(null)}
          onSubmit={async (reason) => {
            const res = await reopen({ month, reason });
            if (!("error" in res)) setDialog(null);
          }}
        />
      )}
      {typeof dialog === "object" && dialog !== null && (
        <NoteDialog
          title={t(dialog.decision === "RESOLVE" ? "resolveTitle" : "rejectTitle", {
            name: dialog.dispute.mpo.name,
          })}
          intro={<p className="text-slate-700">{dialog.dispute.reason}</p>}
          label={t("response")}
          submitLabel={t(dialog.decision === "RESOLVE" ? "resolve" : "rejectDispute")}
          minLength={3}
          danger={dialog.decision === "REJECT"}
          loading={resolving.isLoading}
          error={resolving.error}
          onClose={() => setDialog(null)}
          onSubmit={async (note) => {
            const res = await resolve({ id: dialog.dispute.id, decision: dialog.decision, note });
            if (!("error" in res)) setDialog(null);
          }}
        />
      )}
    </section>
  );
}
