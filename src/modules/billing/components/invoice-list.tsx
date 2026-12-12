"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { Table, type Column } from "@/components/ui/table";
import { useListInvoicesQuery } from "../api";
import type { InvoiceDto, InvoiceStatus } from "../schema";

const PAGE_SIZE = 10;
const TONE: Record<InvoiceStatus, "warning" | "brand" | "neutral"> = {
  OPEN: "warning",
  PAID: "brand",
  VOID: "neutral",
};

export function InvoiceList() {
  const t = useTranslations("billing");
  const format = useFormatter();
  const [page, setPage] = useState(1);
  const { data } = useListInvoicesQuery({ page, pageSize: PAGE_SIZE });
  const day = (iso: string) => format.dateTime(new Date(iso), { dateStyle: "medium" });
  const total = data?.meta.total ?? 0;

  const columns: Column<InvoiceDto>[] = [
    {
      key: "number",
      header: t("invoiceNo"),
      cell: (i) => <span className="font-medium text-slate-900">{i.number}</span>,
    },
    { key: "date", header: t("date"), cell: (i) => day(i.createdAt) },
    { key: "plan", header: t("plan"), cell: (i) => i.planName },
    {
      key: "period",
      header: t("period"),
      cell: (i) =>
        i.periodStart && i.periodEnd
          ? t("periodRange", { from: day(i.periodStart), to: day(i.periodEnd) })
          : "—",
    },
    {
      key: "amount",
      header: t("amount"),
      align: "right",
      cell: (i) => format.number(Number(i.amount), { style: "currency", currency: "BDT" }),
    },
    {
      key: "status",
      header: t("status"),
      cell: (i) => <Badge tone={TONE[i.status]}>{t(`invoiceStatus.${i.status}`)}</Badge>,
    },
    {
      key: "paid",
      header: t("paidBy"),
      cell: (i) =>
        i.paidAt && i.provider
          ? t("paidLine", { provider: t(`providers.${i.provider}`), when: day(i.paidAt) })
          : "—",
    },
  ];
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-base font-semibold text-slate-900">{t("invoicesTitle")}</h2>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(i) => i.id}
        loading={!data}
        caption={t("invoicesTitle")}
        emptyMessage={t("noInvoices")}
      />
      {total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={setPage} />
      )}
    </section>
  );
}
