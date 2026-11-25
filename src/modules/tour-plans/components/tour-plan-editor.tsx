"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useGetMyPlanQuery,
  useGetPlanningOptionsQuery,
  useSaveMyPlanMutation,
  useSubmitMyPlanMutation,
  useWithdrawMyPlanMutation,
} from "../api";
import { frequencyWarnings } from "../rules";
import type { PlanItem, PlanningOptions, TourPlanDto } from "../schema";
import { DayPanel } from "./day-panel";
import { PlanCalendar } from "./plan-calendar";
import { TargetPicker } from "./target-picker";
import { HistoryPanel } from "./history-panel";
import { WarningsPanel } from "./warnings-panel";

export const STATUS_TONE = {
  DRAFT: "neutral",
  SUBMITTED: "warning",
  APPROVED: "brand",
  REJECTED: "danger",
} as const;

/** Loads the plan and the plannable doctors/pharmacies, then shows the editor. */
export function TourPlanEditor({ month }: { month: string }) {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const plan = useGetMyPlanQuery(month);
  const options = useGetPlanningOptionsQuery();
  const error = plan.error ?? options.error;

  if (error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  if (!plan.data || !options.data) {
    return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  }
  // Re-seed local state whenever the stored plan changes status (e.g. after submit).
  return (
    <Editor key={`${plan.data.id}-${plan.data.status}`} plan={plan.data} options={options.data} />
  );
}

const sameTarget = (a: PlanItem, b: PlanItem) =>
  a.date === b.date && a.doctorId === b.doctorId && a.pharmacyId === b.pharmacyId;

function Editor({ plan, options }: { plan: TourPlanDto; options: PlanningOptions }) {
  const t = useTranslations("tourPlans");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const [items, setItems] = useState<PlanItem[]>(plan.items);
  const [dirty, setDirty] = useState(false);
  const [day, setDay] = useState(today.startsWith(plan.month) ? today : `${plan.month}-01`);
  const [picker, setPicker] = useState<"doctor" | "pharmacy" | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [save, saveState] = useSaveMyPlanMutation();
  const [submit, submitState] = useSubmitMyPlanMutation();
  const [withdraw, withdrawState] = useWithdrawMyPlanMutation();

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) m.set(i.date, (m.get(i.date) ?? 0) + 1);
    return m;
  }, [items]);
  const plannedCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) if (i.doctorId) m.set(i.doctorId, (m.get(i.doctorId) ?? 0) + 1);
    return m;
  }, [items]);
  const frequencyDoctors = useMemo(() => {
    const ids = new Set(options.frequencyDoctorIds);
    return options.doctors.filter((d) => ids.has(d.id));
  }, [options]);
  const warnings = useMemo(
    () => frequencyWarnings(frequencyDoctors, items, options.visitsPerMonth),
    [frequencyDoctors, items, options.visitsPerMonth],
  );

  const dayItems = items.filter((i) => i.date === day);
  const selectedIds = new Set(
    dayItems
      .flatMap((i) => (picker === "doctor" ? [i.doctorId] : [i.pharmacyId]))
      .filter(Boolean) as string[],
  );

  const update = (next: PlanItem[]) => {
    setItems(next);
    setDirty(true);
  };
  const toggle = (id: string, on: boolean) => {
    const item: PlanItem =
      picker === "doctor"
        ? { date: day, doctorId: id, pharmacyId: null }
        : { date: day, doctorId: null, pharmacyId: id };
    update(on ? [...items, item] : items.filter((i) => !sameTarget(i, item)));
  };

  const onSave = async () => {
    const result = await save({ month: plan.month, items });
    if ("data" in result) setDirty(false);
  };
  const onSubmit = async () => {
    if (dirty) {
      const saved = await save({ month: plan.month, items });
      if (!("data" in saved)) return setConfirmSubmit(false);
    }
    await submit(plan.month);
    setConfirmSubmit(false);
  };

  const failure = saveState.error ?? submitState.error ?? withdrawState.error;
  const reason = isApiQueryError(failure)
    ? (failure.data as { details?: { reason?: string } }).details?.reason
    : undefined;
  const failureText =
    reason &&
    [
      "target_out_of_scope",
      "day_limit",
      "empty",
      "not_editable",
      "month_closed",
      "no_unit",
      "no_approver",
      "not_submitted",
    ].includes(reason)
      ? t(`errors.${reason as "empty"}`)
      : failure
        ? errorMessage(failure)
        : null;

  const lastRejection = [...plan.history].reverse().find((e) => e.type === "REJECTED");
  const monthLabel = format.dateTime(dayToDate(`${plan.month}-01`), {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

  return (
    <div className="flex flex-col gap-4 pb-24 lg:pb-0">
      <Link
        href="/tour-plans"
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader
        title={t("editorTitle", { month: monthLabel })}
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={STATUS_TONE[plan.status]}>{t(`status.${plan.status}`)}</Badge>
            {t("callCount", { count: items.length })}
            {dirty && <span className="text-amber-700">{t("unsaved")}</span>}
          </span>
        }
      />
      {plan.status === "REJECTED" && lastRejection && (
        <div role="status" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm">
          <p className="font-medium text-red-800">
            {t("rejectedBy", { name: lastRejection.actor })}
          </p>
          <p className="mt-1 whitespace-pre-line text-red-900">{lastRejection.comment}</p>
          <p className="mt-1 text-red-800">{t("fixAndResubmit")}</p>
        </div>
      )}
      {plan.status === "SUBMITTED" && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <span>{t("waitingFor", { name: plan.approver?.name ?? "—" })}</span>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void withdraw(plan.month)}
            loading={withdrawState.isLoading}
          >
            {t("withdraw")}
          </Button>
        </div>
      )}
      {!plan.editable && plan.status !== "SUBMITTED" && (
        <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">
          {t(`locked.${plan.status}`)}
        </p>
      )}
      {failureText && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {failureText}
        </p>
      )}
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
            items={dayItems}
            options={options}
            editable={plan.editable}
            onAdd={setPicker}
            onRemove={(item) => update(items.filter((i) => !sameTarget(i, item)))}
          />
          <WarningsPanel warnings={warnings} checked={frequencyDoctors.length > 0} />
          <HistoryPanel history={plan.history} />
        </div>
      </div>
      {plan.editable && (
        // Sticky action bar on phones; inline on desktop.
        <div className="fixed inset-x-0 bottom-0 z-10 flex gap-2 border-t border-slate-200 bg-white p-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <Button
            variant="secondary"
            size="lg"
            className="flex-1 lg:flex-none"
            onClick={onSave}
            loading={saveState.isLoading}
            disabled={!dirty}
          >
            {t("saveDraft")}
          </Button>
          <Button
            size="lg"
            className="flex-1 lg:flex-none"
            onClick={() => setConfirmSubmit(true)}
            disabled={items.length === 0}
          >
            {plan.status === "REJECTED" ? t("resubmit") : t("submit")}
          </Button>
        </div>
      )}
      {picker && (
        <TargetPicker
          kind={picker}
          day={day}
          options={options}
          selected={selectedIds}
          plannedCount={plannedCount}
          onToggle={toggle}
          onClose={() => setPicker(null)}
        />
      )}
      {confirmSubmit && (
        <Modal
          open
          onClose={() => setConfirmSubmit(false)}
          title={t("submitTitle")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmSubmit(false)}>
                {t("keepEditing")}
              </Button>
              <Button onClick={onSubmit} loading={saveState.isLoading || submitState.isLoading}>
                {t("submitAnyway")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>{t("submitBody", { count: items.length })}</p>
            {warnings.length > 0 && (
              <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
                {t("submitWarnings", { count: warnings.length })}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
