"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate, dhakaDate } from "@/lib/dates";
import { useGetTargetOptionsQuery, useListPrimarySalesQuery } from "../api";
import type { SaleDto } from "../schema";
import { ExportMenu } from "@/modules/exports/components/export-menu";

const PAGE_SIZE = 50;

/** Imported distributor invoice lines (primary sales), filterable by month and place. */
export function PrimarySales() {
  const t = useTranslations("targets.sales");
  const format = useFormatter();
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const [month, setMonth] = useState(() => dhakaDate(new Date()).slice(0, 7));
  const [territoryId, setTerritoryId] = useState("");
  const [distributorId, setDistributorId] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const { data: options } = useGetTargetOptionsQuery();
  const { data, isFetching } = useListPrimarySalesQuery({
    month: month || undefined,
    territoryId: territoryId || undefined,
    distributorId: distributorId || undefined,
    q: q.trim() || undefined,
    page,
    pageSize: PAGE_SIZE,
  });
  const columns: Column<SaleDto>[] = [
    {
      key: "date",
      header: t("date"),
      cell: (r) =>
        format.dateTime(dayToDate(r.invoiceDate), { dateStyle: "medium", timeZone: "UTC" }),
    },
    {
      key: "invoice",
      header: t("invoice"),
      cell: (r) => <span className="font-mono">{r.invoiceNo}</span>,
    },
    { key: "distributor", header: t("distributor"), cell: (r) => r.distributor.name },
    { key: "territory", header: t("territory"), cell: (r) => r.territory.code },
    { key: "product", header: t("product"), cell: (r) => r.product.name },
    { key: "qty", header: t("qty"), align: "right", cell: (r) => format.number(r.qty) },
    { key: "value", header: t("value"), align: "right", cell: (r) => money(r.value) },
  ];
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="order-last ml-auto">
          <ExportMenu
            exportKey="primary-sales"
            params={{
              month: month || undefined,
              territoryId: territoryId || undefined,
              distributorId: distributorId || undefined,
              q: q.trim() || undefined,
            }}
          />
        </div>
        <Input
          type="month"
          label={t("month")}
          value={month}
          onChange={(e) => {
            setMonth(e.target.value);
            setPage(1);
          }}
        />
        <Select
          label={t("territory")}
          value={territoryId}
          placeholder={t("all")}
          onChange={(e) => {
            setTerritoryId(e.target.value);
            setPage(1);
          }}
          options={(options?.territories ?? []).map((o) => ({
            value: o.id,
            label: `${o.code} · ${o.name}`,
          }))}
        />
        <Select
          label={t("distributor")}
          value={distributorId}
          placeholder={t("all")}
          onChange={(e) => {
            setDistributorId(e.target.value);
            setPage(1);
          }}
          options={(options?.distributors ?? []).map((o) => ({
            value: o.id,
            label: `${o.code} · ${o.name}`,
          }))}
        />
        <Input
          label={t("search")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
        />
        {data && (
          <span className="ml-auto text-sm text-slate-700">
            {t("total", { value: money(data.totalValue), count: data.total })}
          </span>
        )}
      </div>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(r) => r.id}
        loading={isFetching && !data}
        caption={t("caption")}
        emptyMessage={t("empty")}
      />
      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={data?.total ?? 0}
        onPageChange={setPage}
      />
    </div>
  );
}
