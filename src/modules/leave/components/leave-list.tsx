"use client";

import { Check, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { dayToDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useCancelLeaveMutation, useDecideLeaveMutation, useListLeavesQuery } from "../api";
import { LEAVE_STATUSES, type LeaveDto, type LeaveStatus } from "../schema";

const TONE = {
  PENDING: "warning",
  APPROVED: "brand",
  REJECTED: "danger",
  CANCELLED: "neutral",
} as const;
const PAGE_SIZE = 20;
const REASONS = ["wrong_status", "own_request", "not_cancellable"] as const;

export function LeaveStatusBadge({ status }: { status: LeaveStatus }) {
  const t = useTranslations("leave.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}

/**
 * Leave requests. Approvers see people in their scope and can decide pending ones; everyone can
 * cancel their own while pending (or approved and not started).
 */
export function LeaveList(props: { userId: string; canDecide: boolean; mine?: boolean }) {
  const t = useTranslations("leave");
  const format = useFormatter();
  const generic = useApiErrorMessage();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<LeaveStatus | "">(props.mine ? "" : "PENDING");
  const { data, isFetching } = useListLeavesQuery({
    page,
    pageSize: PAGE_SIZE,
    status: status || undefined,
    mine: props.mine,
  });
  const [decide, deciding] = useDecideLeaveMutation();
  const [cancel, cancelling] = useCancelLeaveMutation();
  const [note, setNote] = useState<Record<string, string>>({});
  const error = deciding.error ?? cancelling.error;
  const known = REASONS.find((r) => r === apiErrorReason(error));
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const range = (l: LeaveDto) =>
    l.startDate === l.endDate ? day(l.startDate) : `${day(l.startDate)} – ${day(l.endDate)}`;
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="flex flex-col gap-3 text-sm">
      <Select
        aria-label={t("statusFilter")}
        className="w-48"
        value={status}
        placeholder={t("allStatuses")}
        onChange={(e) => {
          setStatus(e.target.value as LeaveStatus | "");
          setPage(1);
        }}
        options={LEAVE_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
      />
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {known ? t(`errors.${known}`) : generic(error)}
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
          {data.items.map((l) => {
            const own = l.user.id === props.userId;
            const cancellable =
              own && (l.status === "PENDING" || (l.status === "APPROVED" && l.startDate > today));
            return (
              <li key={l.id} className="flex flex-col gap-2 px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  {!props.mine && <span className="font-medium text-slate-900">{l.user.name}</span>}
                  <span className="text-slate-700">
                    {t(`types.${l.type}`)} · {range(l)} · {t("days", { count: l.days })}
                  </span>
                  <span className="ml-auto">
                    <LeaveStatusBadge status={l.status} />
                  </span>
                </div>
                <p className="text-slate-600">“{l.reason}”</p>
                {l.decidedBy && (
                  <p className="text-xs text-slate-500">
                    {t("decidedBy", { name: l.decidedBy })}
                    {l.decisionNote && ` · “${l.decisionNote}”`}
                  </p>
                )}
                {props.canDecide && !own && l.status === "PENDING" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Input
                      aria-label={t("note")}
                      placeholder={t("note")}
                      value={note[l.id] ?? ""}
                      maxLength={300}
                      onChange={(e) => setNote((n) => ({ ...n, [l.id]: e.target.value }))}
                      className="w-64"
                    />
                    <Button
                      size="sm"
                      loading={deciding.isLoading && deciding.originalArgs?.id === l.id}
                      onClick={() =>
                        void decide({
                          id: l.id,
                          decision: "APPROVE",
                          note: note[l.id]?.trim() || undefined,
                        })
                      }
                    >
                      <Check className="size-4" aria-hidden />
                      {t("approve")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        void decide({
                          id: l.id,
                          decision: "REJECT",
                          note: note[l.id]?.trim() || undefined,
                        })
                      }
                    >
                      <X className="size-4" aria-hidden />
                      {t("reject")}
                    </Button>
                  </div>
                )}
                {cancellable && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="self-start"
                    onClick={() => {
                      if (window.confirm(t("cancelConfirm"))) void cancel(l.id);
                    }}
                  >
                    {t("cancel")}
                  </Button>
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
