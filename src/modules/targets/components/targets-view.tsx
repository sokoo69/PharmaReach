"use client";

import { Pencil, Plus, Trash2, Upload } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonClasses } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Num } from "@/components/ui/num";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { cn } from "@/lib/cn";
import { dhakaDate } from "@/lib/dates";
import { useDates } from "@/lib/i18n/use-dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useDeleteTargetMutation, useGetTargetOptionsQuery, useListTargetsQuery } from "../api";
import { MONTHS } from "../rules";
import { TARGET_TYPES, type TargetDto, type TargetType } from "../schema";
import { PrimarySales } from "./primary-sales";
import { TargetForm } from "./target-form";

type Tab = "targets" | "sales";
const PAGE_SIZE = 25;

/** National Sales Manager: targets by territory and product, achievement, primary sales. */
export function TargetsView(props: { canManage: boolean; canSales: boolean; canImport: boolean }) {
  const t = useTranslations("targets");
  const [tab, setTab] = useState<Tab>("targets");
  const tabs: Tab[] = props.canSales ? ["targets", "sales"] : ["targets"];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          props.canImport && (
            <Link href="/targets/sales-import" className={buttonClasses({ variant: "secondary" })}>
              <Upload className="size-4" aria-hidden />
              {t("importSales")}
            </Link>
          )
        }
      />
      {tabs.length > 1 && (
        <div
          role="tablist"
          aria-label={t("title")}
          className="flex gap-1 border-b border-slate-200"
        >
          {tabs.map((k) => (
            <button
              key={k}
              role="tab"
              type="button"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={cn(
                "-mb-px h-11 border-b-2 px-4 text-sm font-medium",
                tab === k
                  ? "border-brand-600 text-brand-700"
                  : "border-transparent text-slate-600 hover:text-slate-900",
              )}
            >
              {t(`tabs.${k}`)}
            </button>
          ))}
        </div>
      )}
      {tab === "targets" ? <Targets canManage={props.canManage} /> : <PrimarySales />}
    </div>
  );
}

export function Pct({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-slate-400">—</span>;
  const tone = pct >= 100 ? "bg-brand-600" : pct >= 75 ? "bg-amber-500" : "bg-red-500";
  return (
    <span className="inline-flex items-center gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        <span className={cn("block h-full", tone)} style={{ width: `${Math.min(pct, 100)}%` }} />
      </span>
      <span className="w-12 text-right tabular-nums">
        <Num value={pct} />%
      </span>
    </span>
  );
}

function Targets({ canManage }: { canManage: boolean }) {
  const t = useTranslations("targets");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const dates = useDates();
  const generic = useApiErrorMessage();
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const monthName = (m: number) => dates.monthName(m);
  const yearNow = Number(dhakaDate(new Date()).slice(0, 4));
  const [year, setYear] = useState(yearNow);
  const [type, setType] = useState<TargetType>("PRIMARY");
  const [month, setMonth] = useState<number | undefined>(Number(dhakaDate(new Date()).slice(5, 7)));
  const [territoryId, setTerritoryId] = useState("");
  const [productId, setProductId] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<TargetDto | "new" | null>(null);
  const [open, setOpen] = useState<TargetDto | null>(null);
  const { data: options } = useGetTargetOptionsQuery();
  const { data, isFetching } = useListTargetsQuery({
    year,
    type,
    month,
    territoryId: territoryId || undefined,
    productId: productId || undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const [remove, removing] = useDeleteTargetMutation();
  const reset = () => setPage(1);

  const columns: Column<TargetDto>[] = [
    {
      key: "territory",
      header: t("territory"),
      cell: (r) => (
        <span>
          <span className="font-medium text-slate-900">{r.territory.code}</span>{" "}
          <span className="text-slate-500">{r.territory.name}</span>
        </span>
      ),
    },
    { key: "product", header: t("product"), cell: (r) => r.product?.name ?? t("allProducts") },
    { key: "target", header: t("target"), align: "right", cell: (r) => money(r.period.value) },
    {
      key: "achieved",
      header: t("achieved"),
      align: "right",
      cell: (r) => money(r.period.achievedValue),
    },
    { key: "pct", header: t("pct"), cell: (r) => <Pct pct={r.period.pct} /> },
    {
      key: "units",
      header: t("units"),
      align: "right",
      cell: (r) =>
        r.period.qty === null
          ? "—"
          : t("unitsOf", { done: r.period.achievedQty ?? 0, target: r.period.qty }),
    },
    ...(canManage
      ? [
          {
            key: "actions",
            header: <span className="sr-only">{t("actions")}</span>,
            cell: (r: TargetDto) => (
              <span className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("edit")}
                  onClick={() => setEditing(r)}
                >
                  <Pencil className="size-4" aria-hidden />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label={t("delete")}
                  loading={removing.isLoading && removing.originalArgs === r.id}
                  onClick={() => {
                    if (window.confirm(t("deleteConfirm"))) void remove(r.id);
                  }}
                >
                  <Trash2 className="size-4" aria-hidden />
                </Button>
              </span>
            ),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <Select
          label={t("type")}
          value={type}
          onChange={(e) => {
            setType(e.target.value as TargetType);
            reset();
          }}
          options={TARGET_TYPES.map((v) => ({ value: v, label: t(`types.${v}`) }))}
        />
        <Select
          label={t("year")}
          value={String(year)}
          onChange={(e) => {
            setYear(Number(e.target.value));
            reset();
          }}
          options={[yearNow - 1, yearNow, yearNow + 1].map((y) => ({
            value: String(y),
            label: format.number(y, { useGrouping: false }),
          }))}
        />
        <Select
          label={t("period")}
          value={month ? String(month) : ""}
          placeholder={t("wholeYear")}
          onChange={(e) => setMonth(e.target.value ? Number(e.target.value) : undefined)}
          options={MONTHS.map((m) => ({ value: String(m), label: monthName(m) }))}
        />
        <Select
          label={t("territory")}
          value={territoryId}
          placeholder={t("allTerritories")}
          onChange={(e) => {
            setTerritoryId(e.target.value);
            reset();
          }}
          options={(options?.territories ?? []).map((o) => ({
            value: o.id,
            label: `${o.code} · ${o.name}`,
          }))}
        />
        <Select
          label={t("product")}
          value={productId}
          placeholder={t("anyProduct")}
          onChange={(e) => {
            setProductId(e.target.value);
            reset();
          }}
          options={[
            { value: "all", label: t("allProductsOnly") },
            ...(options?.products ?? []).map((o) => ({ value: o.id, label: o.name })),
          ]}
        />
        {canManage && (
          <Button className="ml-auto" onClick={() => setEditing("new")}>
            <Plus className="size-4" aria-hidden />
            {t("new")}
          </Button>
        )}
      </div>
      <p className="text-xs text-slate-500">{t(`achievedFrom.${type}`)}</p>
      {removing.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {generic(removing.error)}
        </p>
      ) : null}
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("caption")}
        emptyMessage={t("empty")}
        onRowClick={setOpen}
      />
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
      {editing && (
        <TargetForm
          target={editing === "new" ? undefined : editing}
          defaults={{ year, type }}
          onClose={() => setEditing(null)}
        />
      )}
      {open && (
        <Modal
          open
          title={t("monthsOf", {
            territory: open.territory.code,
            product: open.product?.name ?? t("allProducts"),
          })}
          onClose={() => setOpen(null)}
          footer={
            <Button variant="ghost" onClick={() => setOpen(null)}>
              {tCommon("close")}
            </Button>
          }
        >
          <p className="mb-3 text-sm text-slate-600">
            {t("annualLine", {
              value: money(open.annualValue),
              split: open.even ? t("splits.even") : t("splits.custom"),
            })}
            {open.annualQty !== null && ` · ${t("unitsCount", { count: open.annualQty })}`}
          </p>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              {open.months.map((m) => (
                <tr key={m.month}>
                  <td className="py-1.5 text-slate-600">{monthName(m.month)}</td>
                  <td className="py-1.5 text-right tabular-nums">{money(m.value)}</td>
                  <td className="w-24 py-1.5 text-right text-slate-500 tabular-nums">
                    <Num value={m.qty} empty="" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Modal>
      )}
    </div>
  );
}
