"use client";

import { Pencil, Plus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateBatchMutation,
  useGetSampleOptionsQuery,
  useListBatchesQuery,
  useUpdateBatchMutation,
} from "../api";
import { batchInputSchema, type BatchDto } from "../schema";

/** Received batches with what is out with MPOs and what is left; add or correct a batch. */
export function BatchesTab({ canManage }: { canManage: boolean }) {
  const t = useTranslations("samples");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const { data = [], isLoading, error } = useListBatchesQuery();
  const [editing, setEditing] = useState<BatchDto | "new" | null>(null);
  const day = (d: string) =>
    format.dateTime(dayToDate(d), { dateStyle: "medium", timeZone: "UTC" });

  const columns: Column<BatchDto>[] = [
    {
      key: "product",
      header: t("product"),
      cell: (b) => <span className="font-medium text-slate-900">{b.product.name}</span>,
    },
    {
      key: "batch",
      header: t("batch"),
      cell: (b) => <span className="font-mono">{b.batchNo}</span>,
    },
    {
      key: "expiry",
      header: t("expiry"),
      cell: (b) => (
        <span className="inline-flex items-center gap-2">
          {day(b.expiry)}
          {b.expired ? (
            <Badge tone="danger">{t("expired")}</Badge>
          ) : (
            b.nearExpiry && <Badge tone="warning">{t("nearExpiry")}</Badge>
          )}
        </span>
      ),
    },
    {
      key: "received",
      header: t("received"),
      align: "right",
      cell: (b) => <Num value={b.qtyReceived} />,
    },
    { key: "out", header: t("withMpos"), align: "right", cell: (b) => <Num value={b.qtyOut} /> },
    {
      key: "available",
      header: t("available"),
      align: "right",
      cell: (b) => (
        <span className="font-semibold">
          <Num value={b.qtyAvailable} />
        </span>
      ),
    },
  ];
  if (canManage) {
    columns.push({
      key: "edit",
      header: <span className="sr-only">{t("edit")}</span>,
      align: "right",
      cell: (b) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setEditing(b)}
          aria-label={t("editBatch", { batch: b.batchNo })}
        >
          <Pencil className="size-4" aria-hidden />
        </Button>
      ),
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {canManage && (
        <Button className="self-start" onClick={() => setEditing("new")}>
          <Plus className="size-4" aria-hidden />
          {t("newBatch")}
        </Button>
      )}
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <Table
          columns={columns}
          rows={data}
          getRowKey={(b) => b.id}
          loading={isLoading}
          caption={t("batchesTitle")}
          emptyMessage={t("noBatches")}
        />
      )}
      {editing && (
        <BatchModal batch={editing === "new" ? null : editing} onClose={() => setEditing(null)} />
      )}
    </div>
  );
}

function BatchModal({ batch, onClose }: { batch: BatchDto | null; onClose: () => void }) {
  const t = useTranslations("samples");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data: options } = useGetSampleOptionsQuery(undefined, { skip: Boolean(batch) });
  const [create, createState] = useCreateBatchMutation();
  const [update, updateState] = useUpdateBatchMutation();
  const state = batch ? updateState : createState;
  const [form, setForm] = useState({
    productId: batch?.product.id ?? "",
    batchNo: batch?.batchNo ?? "",
    expiry: batch?.expiry ?? "",
    qtyReceived: batch ? String(batch.qtyReceived) : "",
  });
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, qtyReceived: Number(form.qtyReceived) };
    const parsed = batchInputSchema.safeParse(body);
    if (!parsed.success)
      return setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
    setInvalid(new Set());
    const result = batch
      ? await update({ id: batch.id, body: { expiry: body.expiry, qtyReceived: body.qtyReceived } })
      : await create(body);
    if ("data" in result) onClose();
  };
  const reason = isApiQueryError(state.error)
    ? (state.error.data as { details?: { reason?: string } }).details?.reason
    : undefined;
  const message =
    reason === "batch_exists" || reason === "below_allocated"
      ? t(`errors.${reason}`)
      : state.error
        ? errorMessage(state.error)
        : null;

  return (
    <Modal
      open
      onClose={onClose}
      title={batch ? t("editBatch", { batch: batch.batchNo }) : t("newBatch")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="batch-form" loading={state.isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="batch-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {message && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {message}
          </p>
        )}
        <Select
          label={t("product")}
          value={form.productId}
          onChange={(e) => set("productId", e.target.value)}
          disabled={Boolean(batch)}
          placeholder={tCommon("selectPlaceholder")}
          error={invalid.has("productId") ? t("errors.product") : undefined}
          options={
            batch
              ? [{ value: batch.product.id, label: batch.product.name }]
              : (options?.products ?? []).map((p) => ({
                  value: p.id,
                  label: `${p.code} · ${p.name}`,
                }))
          }
        />
        <Input
          label={t("batch")}
          value={form.batchNo}
          onChange={(e) => set("batchNo", e.target.value.toUpperCase())}
          disabled={Boolean(batch)}
          maxLength={40}
          className="font-mono"
          error={invalid.has("batchNo") ? t("errors.batchNo") : undefined}
        />
        <div className="grid grid-cols-2 gap-4">
          <Input
            type="date"
            label={t("expiry")}
            value={form.expiry}
            onChange={(e) => set("expiry", e.target.value)}
            error={invalid.has("expiry") ? t("errors.expiry") : undefined}
          />
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            label={t("received")}
            value={form.qtyReceived}
            onChange={(e) => set("qtyReceived", e.target.value)}
            error={invalid.has("qtyReceived") ? t("errors.qty") : undefined}
          />
        </div>
      </form>
    </Modal>
  );
}
