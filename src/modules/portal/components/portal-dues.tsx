"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { usePortalDuesQuery } from "../api";
import type { PortalDueRow } from "../schema";
import { PortalError, useMoney } from "./portal-common";

const PAGE_SIZE = 20;

export function PortalDues() {
  const t = useTranslations("portal");
  const money = useMoney();
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState<"due" | "all">("due");
  const [q, setQ] = useState("");
  const { data, error } = usePortalDuesQuery({
    page,
    pageSize: PAGE_SIZE,
    filter,
    q: q.trim() || undefined,
  });
  if (error) return <PortalError error={error} />;
  const columns: Column<PortalDueRow>[] = [
    {
      key: "pharmacy",
      header: t("pharmacy"),
      cell: (r) => (
        <span className="flex flex-col">
          <span className="font-medium text-slate-900">{r.name}</span>
          <span className="text-xs text-slate-500">{r.address}</span>
        </span>
      ),
    },
    {
      key: "phone",
      header: t("phone"),
      cell: (r) =>
        r.phone ? (
          <a href={`tel:${r.phone}`} className="text-brand-700 hover:underline">
            {r.phone}
          </a>
        ) : (
          "—"
        ),
    },
    {
      key: "delivered",
      header: t("deliveredValue"),
      align: "right",
      cell: (r) => money(r.deliveredValue),
    },
    {
      key: "due",
      header: t("due"),
      align: "right",
      cell: (r) => <span className="font-semibold">{money(r.due)}</span>,
    },
  ];
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={t("duesTitle")}
        subtitle={t("duesSubtitle", { total: money(data?.totalDue ?? "0") })}
      />
      <div className="flex flex-wrap gap-3">
        <Input
          type="search"
          aria-label={t("searchPharmacy")}
          placeholder={t("searchPharmacy")}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          className="w-64"
        />
        <Select
          aria-label={t("show")}
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value as "due" | "all");
            setPage(1);
          }}
          options={[
            { value: "due", label: t("onlyDue") },
            { value: "all", label: t("allPharmacies") },
          ]}
        />
      </div>
      <Table
        columns={columns}
        rows={data?.items ?? []}
        getRowKey={(r) => r.id}
        loading={!data}
        caption={t("duesTitle")}
        emptyMessage={t("noDues")}
      />
      {data && data.total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={data.total} onPageChange={setPage} />
      )}
    </div>
  );
}
