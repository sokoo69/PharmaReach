"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TARGET_TYPES, type TargetType } from "@/modules/targets/schema";
import {
  useDecideIncentiveProposalMutation,
  useGetIncentivePolicyQuery,
  useProposeIncentiveRuleMutation,
  useWithdrawIncentiveProposalMutation,
} from "../api";
import type { ProposalDto, ProposalStatus, RuleDto } from "../schema";
import { ErrorNote, NoteDialog } from "./note-dialog";

const TONE: Record<ProposalStatus, "neutral" | "brand" | "warning" | "danger"> = {
  PENDING: "warning",
  APPROVED: "brand",
  REJECTED: "danger",
  WITHDRAWN: "neutral",
};

/** Incentive policy: the approved rule, a pending change awaiting the NSM, and the history. */
export function PolicyPanel({
  userId,
  canManage,
  canApprove,
}: {
  userId: string;
  canManage: boolean;
  canApprove: boolean;
}) {
  const t = useTranslations("incentives");
  const { data, isLoading } = useGetIncentivePolicyQuery();
  if (isLoading || !data) return <p className="text-sm text-slate-500">{t("loading")}</p>;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <p className="text-sm text-slate-600">{t("ruleHelp")}</p>
      <ActiveRule rule={data.active} />
      {data.pending ? (
        <PendingCard
          proposal={data.pending}
          own={data.pending.proposedBy.id === userId}
          canManage={canManage}
          canApprove={canApprove}
        />
      ) : (
        canManage && <ProposeForm key={data.active?.approvedAt ?? "new"} rule={data.active} />
      )}
      {data.history.length > 0 && <History rows={data.history} />}
    </div>
  );
}

function RuleLine({ r }: { r: Pick<RuleDto, "basis" | "thresholdPct" | "ratePct"> }) {
  const t = useTranslations("incentives");
  const tTypes = useTranslations("targets.types");
  return (
    <>
      {t("ruleSummary", {
        thresholdPct: Number(r.thresholdPct),
        ratePct: Number(r.ratePct),
        basis: tTypes(r.basis),
      })}
    </>
  );
}

function ActiveRule({ rule }: { rule: RuleDto | null }) {
  const t = useTranslations("incentives.policy");
  const format = useFormatter();
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-sm font-semibold text-slate-900">{t("active")}</h2>
      {rule ? (
        <>
          <p className="mt-1 text-sm text-slate-700">
            <RuleLine r={rule} />
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {t("approvedLine", {
              proposer: rule.updatedBy,
              approver: rule.approvedBy,
              when: format.dateTime(new Date(rule.approvedAt), { dateStyle: "medium" }),
            })}
          </p>
        </>
      ) : (
        <p className="mt-1 text-sm text-slate-500">{t("none")}</p>
      )}
    </section>
  );
}

function PendingCard({
  proposal,
  own,
  canManage,
  canApprove,
}: {
  proposal: ProposalDto;
  own: boolean;
  canManage: boolean;
  canApprove: boolean;
}) {
  const t = useTranslations("incentives.policy");
  const format = useFormatter();
  const [decide, deciding] = useDecideIncentiveProposalMutation();
  const [withdraw, withdrawing] = useWithdrawIncentiveProposalMutation();
  const [dialog, setDialog] = useState<"APPROVE" | "REJECT" | null>(null);
  return (
    <section className="rounded-lg border border-amber-200 bg-amber-50/50 p-4">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold text-slate-900">{t("pending")}</h2>
        <Badge tone="warning">{t("status.PENDING")}</Badge>
      </div>
      <p className="mt-1 text-sm text-slate-700">
        <RuleLine r={proposal} />
      </p>
      <p className="mt-1 text-xs text-slate-500">
        {t("proposedLine", {
          name: proposal.proposedBy.name,
          when: format.dateTime(new Date(proposal.createdAt), { dateStyle: "medium" }),
        })}
      </p>
      {proposal.note && <p className="mt-2 text-sm text-slate-700">“{proposal.note}”</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {canApprove && !own && (
          <>
            <Button size="sm" onClick={() => setDialog("APPROVE")}>
              {t("approve")}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setDialog("REJECT")}>
              {t("reject")}
            </Button>
          </>
        )}
        {canApprove && own && <p className="text-xs text-slate-600">{t("ownHint")}</p>}
        {canManage && own && (
          <Button
            size="sm"
            variant="ghost"
            loading={withdrawing.isLoading}
            onClick={() => {
              if (window.confirm(t("withdrawConfirm"))) void withdraw(proposal.id);
            }}
          >
            {t("withdraw")}
          </Button>
        )}
        {!canApprove && !own && <p className="text-xs text-slate-600">{t("awaiting")}</p>}
      </div>
      <div className="mt-2">
        <ErrorNote error={withdrawing.error} />
      </div>
      {dialog && (
        <NoteDialog
          title={t(dialog === "APPROVE" ? "approveTitle" : "rejectTitle")}
          label={t("decisionNote")}
          submitLabel={t(dialog === "APPROVE" ? "approve" : "reject")}
          minLength={dialog === "REJECT" ? 3 : 0}
          danger={dialog === "REJECT"}
          loading={deciding.isLoading}
          error={deciding.error}
          onClose={() => setDialog(null)}
          onSubmit={async (note) => {
            const res = await decide({ id: proposal.id, decision: dialog, note: note || null });
            if (!("error" in res)) setDialog(null);
          }}
        />
      )}
    </section>
  );
}

const validPct = (v: string, max: number) =>
  /^\d{1,3}(\.\d{1,2})?$/.test(v.trim()) && Number(v) <= max;

function ProposeForm({ rule }: { rule: RuleDto | null }) {
  const t = useTranslations("incentives");
  const tTypes = useTranslations("targets.types");
  const [basis, setBasis] = useState<TargetType>(rule?.basis ?? "SECONDARY");
  const [threshold, setThreshold] = useState(rule ? String(Number(rule.thresholdPct)) : "90");
  const [rate, setRate] = useState(rule ? String(Number(rule.ratePct)) : "2");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState({ threshold: false, rate: false });
  const [propose, saving] = useProposeIncentiveRuleMutation();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = { threshold: !validPct(threshold, 500), rate: !validPct(rate, 100) };
    setErrors(next);
    if (next.threshold || next.rate) return;
    await propose({
      basis,
      thresholdPct: threshold.trim(),
      ratePct: rate.trim(),
      note: note.trim() || null,
    });
  };
  return (
    <form
      onSubmit={submit}
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4"
      noValidate
    >
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{t("policy.propose")}</h2>
        <p className="text-xs text-slate-500">{t("policy.proposeHelp")}</p>
      </div>
      <ErrorNote error={saving.error} />
      <Select
        label={t("basis")}
        value={basis}
        onChange={(e) => setBasis(e.target.value as TargetType)}
        options={TARGET_TYPES.map((v) => ({ value: v, label: tTypes(v) }))}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          inputMode="decimal"
          label={t("thresholdPct")}
          hint={t("thresholdHint")}
          value={threshold}
          onChange={(e) => setThreshold(e.target.value)}
          error={errors.threshold ? t("errors.pct", { max: 500 }) : undefined}
        />
        <Input
          inputMode="decimal"
          label={t("ratePct")}
          hint={t("rateHint")}
          value={rate}
          onChange={(e) => setRate(e.target.value)}
          error={errors.rate ? t("errors.pct", { max: 100 }) : undefined}
        />
      </div>
      <Input
        label={t("policy.note")}
        value={note}
        maxLength={300}
        onChange={(e) => setNote(e.target.value)}
      />
      <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-700">
        {t("example", { threshold: Number(threshold) || 0, rate: Number(rate) || 0 })}
      </p>
      <div>
        <Button type="submit" loading={saving.isLoading}>
          {t("policy.submit")}
        </Button>
      </div>
    </form>
  );
}

function History({ rows }: { rows: ProposalDto[] }) {
  const t = useTranslations("incentives.policy");
  const format = useFormatter();
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold text-slate-900">{t("history")}</h2>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
        {rows.map((p) => (
          <li key={p.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
            <div className="flex items-center gap-2">
              <span className="flex-1 text-slate-800">
                <RuleLine r={p} />
              </span>
              <Badge tone={TONE[p.status]}>{t(`status.${p.status}`)}</Badge>
            </div>
            <span className="text-xs text-slate-500">
              {t("proposedLine", {
                name: p.proposedBy.name,
                when: format.dateTime(new Date(p.createdAt), { dateStyle: "medium" }),
              })}
              {p.decidedBy && p.decidedAt
                ? ` · ${t("decidedLine", {
                    name: p.decidedBy,
                    when: format.dateTime(new Date(p.decidedAt), { dateStyle: "medium" }),
                  })}`
                : ""}
            </span>
            {p.decisionNote && <span className="text-xs text-slate-600">{p.decisionNote}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
