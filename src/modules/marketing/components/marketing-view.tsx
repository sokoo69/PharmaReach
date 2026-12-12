"use client";

import { ExternalLink, Pencil } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Table, type Column } from "@/components/ui/table";
import { dhakaDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useMarketingOverviewQuery } from "../api";
import type { MarketingProduct, SampleOverviewRow } from "../schema";
import { PromotionDialog } from "./promotion-dialog";

const name = (p: { name: string; code: string }) => (
  <span className="flex flex-col">
    <span className="font-medium text-slate-900">{p.name}</span>
    <span className="text-xs text-slate-500">{p.code}</span>
  </span>
);

export function MarketingView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("marketing");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const [missingOnly, setMissingOnly] = useState(false);
  const [editing, setEditing] = useState<MarketingProduct | null>(null);
  const { data, error, isFetching } = useMarketingOverviewQuery(month);
  const num = (n: number) => format.number(n);

  const products = data?.products ?? [];
  const samples = data?.samples ?? [];
  const withLiterature = products.filter((p) => p.literatureUrl).length;

  const focusColumns: Column<MarketingProduct>[] = [
    { key: "name", header: t("product"), cell: name },
    { key: "detailed", header: t("detailed"), align: "right", cell: (p) => num(p.detailed) },
    { key: "doctors", header: t("doctors"), align: "right", cell: (p) => num(p.doctors) },
    {
      key: "positive",
      header: t("positive"),
      align: "right",
      cell: (p) =>
        p.positivePct === null
          ? "—"
          : format.number(p.positivePct / 100, { style: "percent", maximumFractionDigits: 1 }),
    },
    { key: "soldQty", header: t("soldQty"), align: "right", cell: (p) => num(p.soldQty) },
    {
      key: "soldValue",
      header: t("soldValue"),
      align: "right",
      cell: (p) => format.number(Number(p.soldValue), { style: "currency", currency: "BDT" }),
    },
  ];
  const literatureColumns: Column<MarketingProduct>[] = [
    { key: "name", header: t("product"), cell: name },
    {
      key: "focus",
      header: t("focus"),
      cell: (p) => (p.isFocus ? <Badge tone="brand">{t("focus")}</Badge> : "—"),
    },
    {
      key: "literature",
      header: t("literature"),
      cell: (p) =>
        p.literatureUrl ? (
          <a
            href={p.literatureUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-brand-700 inline-flex items-center gap-1 hover:underline"
          >
            <ExternalLink className="size-4" aria-hidden />
            {t("open")}
            <span className="sr-only">{p.name}</span>
          </a>
        ) : (
          <Badge tone="warning">{t("missing")}</Badge>
        ),
    },
    ...(canManage
      ? [
          {
            key: "edit",
            header: <span className="sr-only">{t("edit")}</span>,
            align: "right" as const,
            cell: (p: MarketingProduct) => (
              <Button
                size="sm"
                variant="ghost"
                aria-label={t("editTitle", { name: p.name })}
                onClick={() => setEditing(p)}
              >
                <Pencil className="size-4" aria-hidden />
                {t("edit")}
              </Button>
            ),
          },
        ]
      : []),
  ];
  const sampleColumns: Column<SampleOverviewRow>[] = [
    {
      key: "name",
      header: t("product"),
      cell: (r) => (r.productId ? name(r) : t("total")),
    },
    { key: "allocated", header: t("allocated"), align: "right", cell: (r) => num(r.allocated) },
    {
      key: "mpos",
      header: t("mpos"),
      align: "right",
      cell: (r) => (r.productId ? num(r.mpos) : ""),
    },
    { key: "issued", header: t("issued"), align: "right", cell: (r) => num(r.issued) },
    { key: "held", header: t("held"), align: "right", cell: (r) => num(r.held) },
    { key: "available", header: t("available"), align: "right", cell: (r) => num(r.available) },
    {
      key: "expired",
      header: t("expired"),
      align: "right",
      cell: (r) => (
        <span className={r.expired > 0 ? "font-semibold text-amber-800" : undefined}>
          {num(r.expired)}
        </span>
      ),
    },
  ];
  const sum = (k: "allocated" | "issued" | "held" | "available" | "expired") =>
    samples.reduce((n, r) => n + r[k], 0);
  const sampleTotal: SampleOverviewRow = {
    // An empty id marks the totals row.
    productId: "",
    code: "",
    name: "",
    isFocus: false,
    mpos: 0,
    allocated: sum("allocated"),
    issued: sum("issued"),
    held: sum("held"),
    available: sum("available"),
    expired: sum("expired"),
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="w-48">
        <Input
          type="month"
          label={t("month")}
          value={month}
          onChange={(e) => e.target.value && setMonth(e.target.value)}
        />
      </div>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("focusTitle")}</h2>
        <Table
          columns={focusColumns}
          rows={products.filter((p) => p.isFocus)}
          getRowKey={(p) => p.id}
          loading={isFetching}
          caption={t("focusTitle")}
          emptyMessage={t("noFocus")}
        />
        <p className="text-xs text-slate-500">{t("salesHint")}</p>
      </section>
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t("samplesTitle")}</h2>
          <Link href="/samples" className="text-brand-700 ml-auto text-sm hover:underline">
            {t("allocate")}
          </Link>
        </div>
        <Table
          columns={sampleColumns}
          rows={samples}
          getRowKey={(r) => r.productId}
          loading={isFetching}
          caption={t("samplesTitle")}
          emptyMessage={t("noSamples")}
          footer={sampleTotal}
        />
        <p className="text-xs text-slate-500">{t("samplesHint")}</p>
      </section>
      <section className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base font-semibold text-slate-900">{t("literatureTitle")}</h2>
          <span className="text-sm text-slate-500">
            {t("literatureCount", { count: withLiterature, total: products.length })}
          </span>
          <span className="ml-auto">
            <Checkbox
              label={t("missingOnly")}
              checked={missingOnly}
              onChange={(e) => setMissingOnly(e.target.checked)}
            />
          </span>
        </div>
        <Table
          columns={literatureColumns}
          rows={missingOnly ? products.filter((p) => !p.literatureUrl) : products}
          getRowKey={(p) => p.id}
          loading={isFetching}
          caption={t("literatureTitle")}
          emptyMessage={missingOnly ? t("allSet") : undefined}
        />
      </section>
      {editing && <PromotionDialog product={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}
