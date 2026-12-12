"use client";

import { Check, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useDecideExpenseMutation, useListExpensesQuery } from "../api";
import { MIN_REJECT_NOTE } from "../rules";
import { EXPENSE_STATUSES, type ExpenseStatus } from "../schema";
import { AmountLines, ExpenseStatusBadge, RouteStops, useMoney } from "./expense-parts";

const PAGE_SIZE = 20;
const REASONS = ["wrong_status", "own_request"] as const;

/** Daily claims. Approvers see people in their scope and decide submitted ones. */
export function ExpenseList(props: {
  userId: string;
  canDecide: boolean;
  mine?: boolean;
  initialStatus?: ExpenseStatus | "";
}) {
  const t = useTranslations("expenses");
  const format = useFormatter();
  const money = useMoney();
  const generic = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const [month, setMonth] = useState(dhakaDate(new Date()).slice(0, 7));
  const [status, setStatus] = useState<ExpenseStatus | "">(
    props.initialStatus ?? (props.mine ? "" : "SUBMITTED"),
  );
  const [openId, setOpenId] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const { data, isFetching } = useListExpensesQuery({
    page,
    pageSize: PAGE_SIZE,
    status: status || undefined,
    month: month || undefined,
    mine: props.mine,
  });
  const [decide, deciding] = useDecideExpenseMutation();
  const known = REASONS.find((r) => r === apiErrorReason(deciding.error));
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-44">
          <Input
            type="month"
            label={t("month")}
            value={month}
            onChange={(e) => {
              setMonth(e.target.value);
              setPage(1);
            }}
          />
        </div>
        <Select
          aria-label={t("statusFilter")}
          className="w-44"
          value={status}
          placeholder={t("allStatuses")}
          onChange={(e) => {
            setStatus(e.target.value as ExpenseStatus | "");
            setPage(1);
          }}
          options={EXPENSE_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
        />
        {data && (
          <span className="ml-auto text-slate-700">
            {t("listTotal", { total: money(data.totalAmount) })}
          </span>
        )}
      </div>
      {deciding.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {known ? t(`errors.${known}`) : generic(deciding.error)}
        </p>
      ) : null}
      {!data ? (
        <p className="text-slate-500">{t("loading")}</p>
      ) : !data.items.length ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-slate-500">
          {t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {data.items.map((e) => {
            const own = e.mpo.id === props.userId;
            const open = openId === e.id;
            return (
              <li key={e.id} className="flex flex-col gap-2 px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!props.mine && <span className="font-medium text-slate-900">{e.mpo.name}</span>}
                  <span className="text-slate-700">
                    {day(e.day)} · {t("visitsKm", { count: e.visits, km: Number(e.km) })}
                  </span>
                  <span className="ml-auto font-medium tabular-nums">{money(e.total)}</span>
                  <ExpenseStatusBadge status={e.status} />
                </div>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : e.id)}
                  className="text-brand-700 self-start text-xs font-medium hover:underline"
                >
                  {open ? t("hideDetails") : t("details")}
                </button>
                {open && (
                  <div className="flex flex-col gap-3 rounded-md bg-slate-50 p-3">
                    <RouteStops stops={e.stops} />
                    <AmountLines {...e} />
                  </div>
                )}
                {e.note && <p className="text-slate-600">“{e.note}”</p>}
                {e.reimbursementRef && (
                  <p className="text-xs text-slate-500">
                    {t("reimbursedLine", {
                      day: e.reimbursedOn ? day(e.reimbursedOn) : "",
                      ref: e.reimbursementRef,
                      name: e.reimbursedBy ?? "",
                    })}
                  </p>
                )}
                {e.decidedBy && (
                  <p className="text-xs text-slate-500">
                    {t("decidedBy", { name: e.decidedBy })}
                    {e.decisionNote && ` · “${e.decisionNote}”`}
                  </p>
                )}
                {props.canDecide && !own && e.status === "SUBMITTED" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={t("decisionNote")}
                      placeholder={t("decisionNote")}
                      title={t("rejectNeedsNote")}
                      value={note[e.id] ?? ""}
                      maxLength={300}
                      onChange={(ev) => setNote((n) => ({ ...n, [e.id]: ev.target.value }))}
                      className="w-64"
                    />
                    <Button
                      size="sm"
                      loading={deciding.isLoading && deciding.originalArgs?.id === e.id}
                      onClick={() =>
                        void decide({
                          id: e.id,
                          decision: "APPROVE",
                          note: note[e.id]?.trim() || undefined,
                        })
                      }
                    >
                      <Check className="size-4" aria-hidden />
                      {t("approve")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={(note[e.id]?.trim().length ?? 0) < MIN_REJECT_NOTE}
                      title={t("rejectNeedsNote")}
                      onClick={() =>
                        void decide({
                          id: e.id,
                          decision: "REJECT",
                          note: note[e.id]?.trim() || undefined,
                        })
                      }
                    >
                      <X className="size-4" aria-hidden />
                      {t("reject")}
                    </Button>
                    <span className="w-full text-xs text-slate-500">{t("rejectNeedsNote")}</span>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
      {isFetching && data && <span className="sr-only">{t("loading")}</span>}
    </div>
  );
}
