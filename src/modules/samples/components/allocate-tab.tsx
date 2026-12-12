"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { plannableMonths } from "@/modules/tour-plans/rules";
import {
  useAllocateMutation,
  useGetSampleOptionsQuery,
  useListAllocationsQuery,
  useListBatchesQuery,
} from "../api";
import type { AllocationRow } from "../schema";

const REASONS = ["insufficient_stock", "batch_expired", "month_closed"] as const;

/** Allocate a batch quantity to an MPO for a month; below, that month's allocations. */
export function AllocateTab({ canAllocate }: { canAllocate: boolean }) {
  const t = useTranslations("samples");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const dates = useDates();
  const errorMessage = useApiErrorMessage();
  const months = plannableMonths(dhakaDate(new Date()));
  const [month, setMonth] = useState(months[0]);
  const [form, setForm] = useState({ mpoId: "", batchId: "", qty: "", note: "" });
  const [done, setDone] = useState(false);
  const { data: options } = useGetSampleOptionsQuery(undefined, { skip: !canAllocate });
  const { data: batches = [] } = useListBatchesQuery();
  const { data: rows = [], isLoading } = useListAllocationsQuery({ month });
  const [allocate, state] = useAllocateMutation();
  const usable = batches.filter((b) => !b.expired && b.qtyAvailable > 0);
  const chosen = batches.find((b) => b.id === form.batchId);
  const monthLabel = (m: string) => dates.monthYear(m);
  const set = (k: keyof typeof form, v: string) => {
    setDone(false);
    setForm((f) => ({ ...f, [k]: v }));
  };

  const qty = Number(form.qty);
  const qtyBad =
    form.qty !== "" &&
    (!Number.isInteger(qty) || qty < 1 || (chosen ? qty > chosen.qtyAvailable : false));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.mpoId || !form.batchId || !form.qty || qtyBad) return;
    const result = await allocate({
      month,
      mpoId: form.mpoId,
      batchId: form.batchId,
      qty,
      note: form.note || null,
    });
    if ("data" in result) {
      setForm((f) => ({ ...f, qty: "", note: "" }));
      setDone(true);
    }
  };
  const reason = isApiQueryError(state.error)
    ? (state.error.data as { details?: { reason?: string } }).details?.reason
    : undefined;
  const known = REASONS.find((r) => r === reason);

  const columns: Column<AllocationRow>[] = [
    { key: "mpo", header: t("mpo"), cell: (r) => r.mpo.name },
    { key: "product", header: t("product"), cell: (r) => r.product.name },
    {
      key: "batch",
      header: t("batch"),
      cell: (r) => <span className="font-mono">{r.batch.batchNo}</span>,
    },
    {
      key: "qty",
      header: t("qty"),
      align: "right",
      cell: (r) => (
        <span className="font-semibold">
          <Num value={r.qty} />
        </span>
      ),
    },
    {
      key: "by",
      header: t("by"),
      cell: (r) => (
        <span className="text-slate-600">
          {r.by} ·{" "}
          {format.dateTime(new Date(r.createdAt), { dateStyle: "short", timeStyle: "short" })}
        </span>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="w-full sm:w-64">
        <Select
          label={t("month")}
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          options={months.map((m) => ({ value: m, label: monthLabel(m) }))}
        />
      </div>
      {canAllocate && (
        <form
          onSubmit={submit}
          className="grid gap-4 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
          noValidate
        >
          <Select
            label={t("mpo")}
            value={form.mpoId}
            onChange={(e) => set("mpoId", e.target.value)}
            placeholder={tCommon("selectPlaceholder")}
            options={(options?.people ?? []).map((p) => ({
              value: p.id,
              label: `${p.name} · ${p.territoryCode}`,
            }))}
          />
          <Select
            label={t("batch")}
            value={form.batchId}
            onChange={(e) => set("batchId", e.target.value)}
            placeholder={tCommon("selectPlaceholder")}
            hint={!usable.length ? t("noUsableBatches") : undefined}
            options={usable.map((b) => ({
              value: b.id,
              label: t("batchOption", {
                product: b.product.name,
                batch: b.batchNo,
                available: b.qtyAvailable,
              }),
            }))}
          />
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            max={chosen?.qtyAvailable}
            label={t("qty")}
            value={form.qty}
            onChange={(e) => set("qty", e.target.value)}
            hint={chosen ? t("availableHint", { count: chosen.qtyAvailable }) : undefined}
            error={qtyBad ? t("errors.qtyAvailable") : undefined}
          />
          <Input
            label={t("note")}
            value={form.note}
            onChange={(e) => set("note", e.target.value)}
            maxLength={200}
          />
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
            <Button
              type="submit"
              loading={state.isLoading}
              disabled={!form.mpoId || !form.batchId || !form.qty || qtyBad}
            >
              {t("allocate")}
            </Button>
            {done && (
              <span role="status" className="text-brand-700 text-sm">
                {t("allocated")}
              </span>
            )}
            {state.error && (
              <span role="alert" className="text-sm text-red-700">
                {known ? t(`errors.${known}`) : errorMessage(state.error)}
              </span>
            )}
          </div>
        </form>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">
          {t("allocationsFor", { month: monthLabel(month) })}
        </h2>
        <Table
          columns={columns}
          rows={rows}
          getRowKey={(r) => r.id}
          loading={isLoading}
          caption={t("allocationsFor", { month: monthLabel(month) })}
          emptyMessage={t("noAllocations")}
        />
      </section>
    </div>
  );
}
