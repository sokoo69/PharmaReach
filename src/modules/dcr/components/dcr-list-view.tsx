"use client";

import { Camera, Download, FileText, Search, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { dhakaDate } from "@/lib/dates";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListFieldPeopleQuery } from "@/modules/plan-deviation/api";
import { dcrParams, useListDcrsQuery, type DcrListArgs } from "../api";
import type { DcrListItem } from "../schema";

const PAGE_SIZE = 20;
type Filters = Omit<DcrListArgs, "page" | "pageSize">;

export function DcrListView() {
  const t = useTranslations("dcrList");
  const tDcr = useTranslations("dcr");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const { data: people = [] } = useListFieldPeopleQuery();
  const [search, setSearch] = useState("");
  const [filters, setFilters] = useState<Filters>({ from: today, to: today });
  const [page, setPage] = useState(1);

  useEffect(() => {
    const id = setTimeout(() => {
      setFilters((f) => ({ ...f, q: search.trim() || undefined }));
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const set = (patch: Filters) => {
    setFilters((f) => ({ ...f, ...patch }));
    setPage(1);
  };
  const { data, isFetching, error } = useListDcrsQuery({ page, pageSize: PAGE_SIZE, ...filters });
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "short", timeStyle: "short" });

  const columns: Column<DcrListItem>[] = [
    {
      key: "time",
      header: t("colCheckIn"),
      cell: (r) => (
        <Link href={`/dcr/${r.id}`} className="text-brand-700 font-medium hover:underline">
          {time(r.checkInAt)}
        </Link>
      ),
    },
    { key: "person", header: t("colPerson"), cell: (r) => r.mpo },
    {
      key: "target",
      header: t("colTarget"),
      cell: (r) => (
        <span>
          {r.target.name}{" "}
          <span className="text-xs text-slate-500">
            · {t(`kinds.${r.target.kind}`)} · {r.target.territoryCode}
          </span>
        </span>
      ),
    },
    {
      key: "status",
      header: t("colValid"),
      cell: (r) => (
        <span className="flex flex-wrap items-center gap-1">
          <Badge tone={r.valid ? "brand" : "danger"}>{tDcr(r.valid ? "valid" : "invalid")}</Badge>
          {!r.planned && <Badge tone="warning">{t("unplanned")}</Badge>}
          {!r.checkOutAt && <Badge>{t("open")}</Badge>}
          {r.flagged && (
            <TriangleAlert className="size-4 text-amber-600" aria-label={t("colFlagged")} />
          )}
        </span>
      ),
    },
    {
      key: "report",
      header: t("colProducts"),
      align: "right",
      cell: (r) => (
        <span className="inline-flex items-center gap-2">
          {r.productCount}
          {r.hasPhoto && <Camera className="size-4 text-slate-400" aria-label={t("colPhoto")} />}
        </span>
      ),
    },
  ];

  const yesNo = (v?: "true" | "false") => v ?? "";
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            <Link href="/dcr/daily" className={buttonClasses({ variant: "secondary" })}>
              <FileText className="size-4" aria-hidden />
              {t("dailyReport")}
            </Link>
            <a
              href={`/api/v1/dcr/export?${new URLSearchParams(dcrParams(filters))}`}
              className={buttonClasses({ variant: "secondary" })}
              download
            >
              <Download className="size-4" aria-hidden />
              {t("export")}
            </a>
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Input
          type="date"
          label={t("from")}
          value={filters.from ?? ""}
          max={filters.to}
          onChange={(e) => set({ from: e.target.value || undefined })}
        />
        <Input
          type="date"
          label={t("to")}
          value={filters.to ?? ""}
          min={filters.from}
          onChange={(e) => set({ to: e.target.value || undefined })}
        />
        <Select
          label={t("colPerson")}
          value={filters.userId ?? ""}
          onChange={(e) => set({ userId: e.target.value || undefined })}
          placeholder={t("everyone")}
          options={people.map((p) => ({ value: p.id, label: `${p.name} · ${p.territoryCode}` }))}
        />
        <div className="relative self-end">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("searchPlaceholder")}
            placeholder={t("searchPlaceholder")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          aria-label={t("colKind")}
          value={filters.kind ?? ""}
          onChange={(e) => set({ kind: (e.target.value || undefined) as Filters["kind"] })}
          placeholder={t("allKinds")}
          options={(["DOCTOR", "PHARMACY"] as const).map((k) => ({
            value: k,
            label: t(`kinds.${k}`),
          }))}
        />
        <Select
          aria-label={t("colValid")}
          value={yesNo(filters.valid)}
          onChange={(e) => set({ valid: (e.target.value || undefined) as Filters["valid"] })}
          placeholder={t("allValidity")}
          options={[
            { value: "true", label: tDcr("valid") },
            { value: "false", label: tDcr("invalid") },
          ]}
        />
        <Select
          aria-label={t("colPlanned")}
          value={yesNo(filters.planned)}
          onChange={(e) => set({ planned: (e.target.value || undefined) as Filters["planned"] })}
          placeholder={t("allPlanned")}
          options={[
            { value: "true", label: t("planned") },
            { value: "false", label: t("unplanned") },
          ]}
        />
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
            getRowKey={(r) => r.id}
            loading={isFetching && !data}
            caption={t("title")}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.meta.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}
