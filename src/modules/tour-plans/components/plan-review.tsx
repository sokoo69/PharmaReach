"use client";

import { ArrowLeft, Check, X } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { cn } from "@/lib/cn";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useDecidePlanMutation, useGetPlanForReviewQuery } from "../api";
import type { ReviewPlanDto } from "../schema";
import { DayPanel } from "./day-panel";
import { HistoryPanel } from "./history-panel";
import { PlanCalendar } from "./plan-calendar";
import { STATUS_TONE } from "./tour-plan-editor";
import { WarningsPanel } from "./warnings-panel";

/** Read-only plan for its approver (or owner / national viewer), with approve / reject. */
export function PlanReview({ id }: { id: string }) {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetPlanForReviewQuery(id);
  if (error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  return <Review plan={data} />;
}

function Review({ plan }: { plan: ReviewPlanDto }) {
  const t = useTranslations("tourPlans");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const firstDay = plan.items[0]?.date ?? `${plan.month}-01`;
  const [day, setDay] = useState(today.startsWith(plan.month) ? today : firstDay);
  const [decision, setDecision] = useState<"APPROVE" | "REJECT" | null>(null);
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState(false);
  const [decide, decideState] = useDecidePlanMutation();

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of plan.items) m.set(i.date, (m.get(i.date) ?? 0) + 1);
    return m;
  }, [plan.items]);

  const submitDecision = async () => {
    if (!decision) return;
    if (decision === "REJECT" && comment.trim().length < 3) return setCommentError(true);
    const result = await decide({ id: plan.id, body: { decision, comment } });
    if ("data" in result) setDecision(null);
  };
  const notPending =
    isApiQueryError(decideState.error) &&
    (decideState.error.data as { details?: { reason?: string } }).details?.reason === "not_pending";

  const monthLabel = format.dateTime(dayToDate(`${plan.month}-01`), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className={cn("flex flex-col gap-4", plan.canDecide && "pb-24 lg:pb-0")}>
      <Link
        href="/tour-plans"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader
        title={t("reviewTitle", { name: plan.owner.name, month: monthLabel })}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[plan.status]}>{t(`status.${plan.status}`)}</Badge>
            {t("callCount", { count: plan.items.length })}
          </span>
        }
      />
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <PlanCalendar
          month={plan.month}
          counts={counts}
          selected={day}
          today={today}
          onSelect={setDay}
        />
        <div className="flex flex-col gap-4">
          <DayPanel
            day={day}
            items={plan.items.filter((i) => i.date === day)}
            options={plan}
            editable={false}
            onAdd={() => undefined}
            onRemove={() => undefined}
          />
          <WarningsPanel warnings={plan.warnings} checked={plan.warnings.length > 0} />
          <HistoryPanel history={plan.history} />
        </div>
      </div>
      {plan.canDecide && (
        <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t border-slate-200 bg-white p-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1 lg:flex-none"
            onClick={() => setDecision("REJECT")}
          >
            <X className="size-4" aria-hidden />
            {t("reject")}
          </Button>
          <Button size="lg" className="flex-1 lg:flex-none" onClick={() => setDecision("APPROVE")}>
            <Check className="size-4" aria-hidden />
            {t("approve")}
          </Button>
        </div>
      )}
      {decision && (
        <Modal
          open
          onClose={() => setDecision(null)}
          title={t(decision === "APPROVE" ? "approveTitle" : "rejectTitle")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setDecision(null)}>
                {t("cancel")}
              </Button>
              <Button
                variant={decision === "REJECT" ? "danger" : "primary"}
                onClick={submitDecision}
                loading={decideState.isLoading}
              >
                {t(decision === "APPROVE" ? "approve" : "reject")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            {decideState.error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
                {notPending ? t("errors.not_pending") : errorMessage(decideState.error)}
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="font-medium text-slate-700">
                {t(decision === "REJECT" ? "rejectComment" : "approveComment")}
              </span>
              <textarea
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setCommentError(false);
                }}
                maxLength={500}
                rows={4}
                aria-invalid={commentError || undefined}
                className={cn(
                  "focus:outline-brand-600 rounded-md border px-3 py-2 text-sm focus:outline-2",
                  commentError ? "border-red-500" : "border-slate-300",
                )}
              />
              {commentError && <span className="text-red-600">{t("errors.comment_required")}</span>}
            </label>
          </div>
        </Modal>
      )}
    </div>
  );
}
