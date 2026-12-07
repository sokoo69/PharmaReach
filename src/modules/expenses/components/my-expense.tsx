"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addDays, dhakaDate } from "@/lib/dates";
import { useOnline } from "@/lib/offline/hooks";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useGetExpensePreviewQuery, useSubmitExpenseMutation } from "../api";
import { EXPENSE_SUBMIT_DAYS } from "../rules";
import { AmountLines, ExpenseStatusBadge, RouteStops, useMoney } from "./expense-parts";
import { ExpenseList } from "./expense-list";

const REASONS = ["future_day", "too_old", "no_visits", "already_approved"] as const;

/** MPO: the day's route and DA/TA (worked out by the server), submit, and own claims. */
export function MyExpense({ userId }: { userId: string }) {
  const t = useTranslations("expenses");
  const generic = useApiErrorMessage();
  const money = useMoney();
  const online = useOnline();
  const today = dhakaDate(new Date());
  const [day, setDay] = useState(today);
  const [note, setNote] = useState("");
  const { data, isFetching, error: loadError } = useGetExpensePreviewQuery(day, { skip: !online });
  const [submit, submitting] = useSubmitExpenseMutation();
  const error = submitting.error ?? loadError;
  const known = REASONS.find((r) => r === apiErrorReason(error));

  if (!online) {
    return (
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t("needOnline")}</p>
    );
  }
  const existing = data?.existing;
  const approved = existing?.status === "APPROVED";

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-xl font-semibold text-slate-900">{t("myTitle")}</h1>
      <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div className="max-w-48">
          <Input
            type="date"
            label={t("day")}
            value={day}
            min={addDays(today, -EXPENSE_SUBMIT_DAYS)}
            max={today}
            onChange={(e) => {
              if (e.target.value) setDay(e.target.value);
              submitting.reset();
            }}
          />
        </div>
        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {known ? t(`errors.${known}`) : generic(error)}
          </p>
        ) : null}
        {!data || (isFetching && data.day !== day) ? (
          <p className="text-sm text-slate-500">{t("loading")}</p>
        ) : (
          <>
            {existing && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <ExpenseStatusBadge status={existing.status} />
                <span className="text-slate-600">
                  {t("sentTotal", { total: money(existing.total) })}
                </span>
                {existing.decisionNote && (
                  <span className="text-slate-500">· “{existing.decisionNote}”</span>
                )}
              </div>
            )}
            <div className="flex flex-col gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {t("route", { count: data.calc.visits })}
              </h2>
              <RouteStops stops={data.stops} />
              {data.invalidVisits > 0 && (
                <p className="text-xs text-amber-700">
                  {t("invalidVisits", { count: data.invalidVisits })}
                </p>
              )}
              <p className="text-xs text-slate-500">{t("syncHint")}</p>
            </div>
            <AmountLines
              km={data.calc.km}
              routeKm={data.calc.routeKm}
              capped={data.calc.capped}
              outstation={data.calc.outstation}
              da={data.calc.da}
              ta={data.calc.ta}
              total={data.calc.total}
              taPerKm={data.rates.taPerKm}
            />
            {!approved && (
              <form
                className="flex flex-col gap-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit({ day, note: note.trim() || null }).then((r) => {
                    if ("data" in r) setNote("");
                  });
                }}
              >
                <Input
                  label={t("note")}
                  value={note}
                  maxLength={300}
                  onChange={(e) => setNote(e.target.value)}
                />
                <Button
                  type="submit"
                  loading={submitting.isLoading}
                  disabled={data.calc.visits === 0}
                >
                  {existing ? t("submitAgain") : t("submit")}
                </Button>
                {submitting.isSuccess && (
                  <span role="status" className="text-brand-700 flex items-center gap-1 text-sm">
                    <Check className="size-4" aria-hidden />
                    {t("submitted")}
                  </span>
                )}
              </form>
            )}
          </>
        )}
      </section>
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("myClaims")}</h2>
        <ExpenseList userId={userId} canDecide={false} mine />
      </section>
    </div>
  );
}
