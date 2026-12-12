"use client";

import { useFormatter, useTranslations } from "next-intl";
import { PageHeader } from "@/components/layout/page-header";
import { Table, type Column } from "@/components/ui/table";
import { dayToDate } from "@/lib/dates";
import { usePortalStockQuery } from "../api";
import type { PortalStockRow } from "../schema";
import { PortalError } from "./portal-common";

export function PortalStock() {
  const t = useTranslations("portal");
  const format = useFormatter();
  const { data, error } = usePortalStockQuery();
  if (error) return <PortalError error={error} />;
  const columns: Column<PortalStockRow>[] = [
    {
      key: "product",
      header: t("product"),
      cell: (r) => (
        <span>
          <span className="font-mono text-xs text-slate-500">{r.product.code}</span>{" "}
          {r.product.name}
        </span>
      ),
    },
    { key: "batch", header: t("batch"), cell: (r) => r.batchNo },
    {
      key: "expiry",
      header: t("expiry"),
      cell: (r) => format.dateTime(dayToDate(r.expiry), { dateStyle: "medium", timeZone: "UTC" }),
    },
    {
      key: "inHand",
      header: t("inHand"),
      align: "right",
      cell: (r) => <span className="font-semibold">{format.number(r.inHand)}</span>,
    },
    {
      key: "delivered",
      header: t("deliveredUnits"),
      align: "right",
      cell: (r) => format.number(r.deliveredThisMonth),
    },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t("stockTitle")} subtitle={t("stockSubtitle")} />
      <Table
        columns={columns}
        rows={data ?? []}
        getRowKey={(r) => r.stockItemId}
        loading={!data}
        caption={t("stockTitle")}
        emptyMessage={t("noStock")}
      />
    </div>
  );
}
