"use client";

import { Check, Plus, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import {
  useApproveReturnMutation,
  useGetReturnQuery,
  useListReturnsQuery,
  useRejectReturnMutation,
} from "../api";
import { RETURN_STATUSES, type ReturnDto, type ReturnStatus } from "../schema";
import { ReturnForm } from "./return-form";

const PAGE_SIZE = 20;
const TONE = { PENDING: "warning", APPROVED: "brand", REJECTED: "danger" } as const;

export function ReturnStatusBadge({ status }: { status: ReturnStatus }) {
  const t = useTranslations("returns.status");
  return <Badge tone={TONE[status]}>{t(status)}</Badge>;
}

export function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

/** Return claims in scope: file new ones, and (depot) approve or reject. */
export function ReturnsView({ canCreate, canDecide }: { canCreate: boolean; canDecide: boolean }) {
  const t = useTranslations("returns");
  const format = useFormatter();
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<ReturnStatus | "">("");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const { data, isFetching } = useListReturnsQuery({
    page,
    pageSize: PAGE_SIZE,
    status: status || undefined,
    q: q.trim() || undefined,
  });
  const columns: Column<ReturnDto>[] = [
    { key: "no", header: "#", cell: (r) => <span className="font-mono text-xs">{r.claimNo}</span> },
    {
      key: "pharmacy",
      header: t("pharmacy"),
      cell: (r) => <span className="font-medium text-slate-900">{r.pharmacy.name}</span>,
    },
    { key: "depot", header: t("depot"), cell: (r) => r.depot.name },
    { key: "by", header: t("filedBy"), cell: (r) => r.createdBy },
    {
      key: "at",
      header: t("filedAt"),
      cell: (r) => format.dateTime(new Date(r.createdAt), { dateStyle: "medium" }),
    },
    { key: "amount", header: t("amount"), align: "right", cell: (r) => money(r.amount) },
    { key: "status", header: t("statusCol"), cell: (r) => <ReturnStatusBadge status={r.status} /> },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canCreate && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden />
              {t("new")}
            </Button>
          )
        }
      />
      <div className="flex flex-wrap gap-3">
        <Input
          type="search"
          aria-label={t("search")}
          placeholder={t("search")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="w-72"
        />
        <Select
          aria-label={t("statusCol")}
          value={status}
          placeholder={t("allStatuses")}
          onChange={(e) => {
            setStatus(e.target.value as ReturnStatus | "");
            setPage(1);
          }}
          options={RETURN_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
        />
      </div>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("title")}
        emptyMessage={t("empty")}
        onRowClick={(r) => setOpenId(r.id)}
      />
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
      {openId && <ReturnDetail id={openId} canDecide={canDecide} onClose={() => setOpenId(null)} />}
      {creating && (
        <Modal open size="lg" title={t("new")} onClose={() => setCreating(false)}>
          <ReturnForm onDone={() => setCreating(false)} />
        </Modal>
      )}
    </div>
  );
}

const REASONS = ["wrong_status", "batch_expiry_mismatch", "not_your_depot"] as const;

export function ReturnDetail({
  id,
  canDecide,
  onClose,
}: {
  id: string;
  canDecide: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("returns");
  const tCommon = useTranslations("common");
  const generic = useApiErrorMessage();
  const format = useFormatter();
  const money = useMoney();
  const { data: r } = useGetReturnQuery(id);
  const [approve, approving] = useApproveReturnMutation();
  const [reject, rejecting] = useRejectReturnMutation();
  const [reason, setReason] = useState("");
  const [rejectMode, setRejectMode] = useState(false);
  const error = approving.error ?? rejecting.error;
  const known = REASONS.find((k) => k === apiErrorReason(error));
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });
  const pending = r?.status === "PENDING" && canDecide;
  return (
    <Modal
      open
      size="lg"
      onClose={onClose}
      title={r ? t("detailTitle", { claimNo: r.claimNo }) : tCommon("loading")}
      footer={
        pending && (
          <div className="flex flex-wrap items-end justify-end gap-2">
            {rejectMode ? (
              <>
                <Input
                  aria-label={t("rejectReason")}
                  placeholder={t("rejectReason")}
                  value={reason}
                  maxLength={300}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-64"
                />
                <Button variant="ghost" onClick={() => setRejectMode(false)}>
                  {tCommon("cancel")}
                </Button>
                <Button
                  variant="danger"
                  disabled={reason.trim().length < 3}
                  loading={rejecting.isLoading}
                  onClick={() => void reject({ id, reason: reason.trim() })}
                >
                  {t("reject")}
                </Button>
              </>
            ) : (
              <>
                <Button variant="ghost" onClick={() => setRejectMode(true)}>
                  <X className="size-4" aria-hidden />
                  {t("reject")}
                </Button>
                <Button loading={approving.isLoading} onClick={() => void approve({ id })}>
                  <Check className="size-4" aria-hidden />
                  {t("approve")}
                </Button>
              </>
            )}
          </div>
        )
      }
    >
      {!r ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          {error ? (
            <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
              {known ? t(`errors.${known}`) : generic(error)}
            </p>
          ) : null}
          <div className="flex flex-wrap items-start gap-3">
            <div className="flex-1">
              <p className="font-semibold text-slate-900">{r.pharmacy.name}</p>
              <p className="text-slate-600">{r.pharmacy.address}</p>
              <p className="text-xs text-slate-500">
                {t("depot")}: {r.depot.name}
                {r.order && ` · ${t("order")}: ${r.order.orderNo}`}
              </p>
            </div>
            <ReturnStatusBadge status={r.status} />
          </div>
          <ul className="flex flex-col divide-y divide-slate-100">
            {r.lines.map((l, i) => (
              <li key={i} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="flex-1">
                  {l.name} × <Num value={l.qty} />
                  <span className="block text-xs text-slate-500">
                    {t("batchLine", { batchNo: l.batchNo, expiry: day(l.expiry) })}
                  </span>
                </span>
                <Badge tone={l.condition === "GOOD" ? "brand" : "warning"}>
                  {t(`conditions.${l.condition}`)}
                </Badge>
                <span className="w-24 text-right">{money(l.lineTotal)}</span>
              </li>
            ))}
            <li className="flex justify-between py-1.5 font-semibold">
              <span>{t("amount")}</span>
              <span>{money(r.amount)}</span>
            </li>
          </ul>
          {pending && <p className="text-slate-600">{t("approveHint")}</p>}
          {r.note && <p className="text-slate-700">“{r.note}”</p>}
          <p className="text-xs text-slate-500">
            {t("filed", {
              by: r.createdBy,
              at: format.dateTime(new Date(r.createdAt), {
                dateStyle: "medium",
                timeStyle: "short",
              }),
            })}
          </p>
          {r.decidedBy && r.decidedAt && (
            <p className="text-xs text-slate-500">
              {t("decided", {
                status: t(`status.${r.status}`),
                by: r.decidedBy,
                at: format.dateTime(new Date(r.decidedAt), {
                  dateStyle: "medium",
                  timeStyle: "short",
                }),
              })}
              {r.decisionNote && ` · “${r.decisionNote}”`}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
