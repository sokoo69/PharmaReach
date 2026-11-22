"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useAuditFacetsQuery, useListAuditQuery } from "../api";
import type { AuditEntryDto } from "../schema";
import { AuditDetailModal } from "./audit-detail-modal";
import { useAuditLabels } from "./use-audit-labels";

const PAGE_SIZE = 25;
const EMPTY = { actorId: "", entity: "", from: "", to: "" };

export function AuditLogView() {
  const t = useTranslations("auditPage");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const labels = useAuditLabels();
  const errorMessage = useApiErrorMessage();
  const [filters, setFilters] = useState(EMPTY);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<AuditEntryDto | null>(null);

  const { data: facets } = useAuditFacetsQuery();
  const { data, isFetching, error } = useListAuditQuery({ page, pageSize: PAGE_SIZE, ...filters });

  const setFilter = (key: keyof typeof EMPTY, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const columns: Column<AuditEntryDto>[] = [
    {
      key: "when",
      header: t("colWhen"),
      cell: (e) =>
        format.dateTime(new Date(e.createdAt), { dateStyle: "medium", timeStyle: "short" }),
    },
    { key: "who", header: t("colWho"), cell: (e) => e.actor?.name ?? t("system") },
    { key: "action", header: t("colAction"), cell: (e) => labels.action(e.action) },
    { key: "entity", header: t("colEntity"), cell: (e) => labels.entity(e.entity) },
    {
      key: "details",
      header: <span className="sr-only">{t("details")}</span>,
      align: "right",
      cell: (e) => (
        <Button variant="ghost" size="sm" onClick={() => setSelected(e)}>
          {t("details")}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-3 rounded-lg border border-slate-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_auto_auto_auto] lg:items-end">
        <Select
          label={t("filterUser")}
          value={filters.actorId}
          onChange={(e) => setFilter("actorId", e.target.value)}
          placeholder={t("all")}
          options={(facets?.actors ?? []).map((a) => ({ value: a.id, label: a.name }))}
        />
        <Select
          label={t("filterEntity")}
          value={filters.entity}
          onChange={(e) => setFilter("entity", e.target.value)}
          placeholder={t("all")}
          options={(facets?.entities ?? []).map((e) => ({ value: e, label: labels.entity(e) }))}
        />
        <Input
          type="date"
          label={t("from")}
          value={filters.from}
          max={filters.to || undefined}
          onChange={(e) => setFilter("from", e.target.value)}
        />
        <Input
          type="date"
          label={t("to")}
          value={filters.to}
          min={filters.from || undefined}
          onChange={(e) => setFilter("to", e.target.value)}
        />
        <Button
          variant="ghost"
          onClick={() => {
            setFilters(EMPTY);
            setPage(1);
          }}
        >
          {t("reset")}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <>
          <Table
            columns={columns}
            rows={data?.items ?? []}
            getRowKey={(e) => e.id}
            loading={isFetching && !data}
            caption={t("title")}
            emptyMessage={tCommon("noData")}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.meta.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
      {selected && <AuditDetailModal entry={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}
