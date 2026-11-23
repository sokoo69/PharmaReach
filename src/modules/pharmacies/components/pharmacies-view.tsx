"use client";

import { AlertTriangle, Download, FileUp, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { pharmacyParams, useGetPharmacyOptionsQuery, useListPharmaciesQuery } from "../api";
import { PHARMACY_STATUSES, type PharmacyDto, type PharmacyStatus } from "../schema";

const PAGE_SIZE = 20;
const STATUS_TONE = { ACTIVE: "brand", INACTIVE: "neutral", BLOCKED: "danger" } as const;

/** Display only; amounts stay decimal strings everywhere else. */
const overLimit = (p: PharmacyDto) => Number(p.dueAmount) > Number(p.creditLimit);

export function PharmaciesView({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("pharmaciesPage");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const { data: options } = useGetPharmacyOptionsQuery();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<PharmacyStatus | "">("");
  const [territoryId, setTerritoryId] = useState("");
  const [onlyOverLimit, setOnlyOverLimit] = useState(false);
  const [page, setPage] = useState(1);

  // Debounce search; a new search starts at page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const filters = { q, status: status || undefined, territoryId, overLimit: onlyOverLimit };
  const { data, isFetching, error } = useListPharmaciesQuery({
    page,
    pageSize: PAGE_SIZE,
    ...filters,
  });
  const exportHref = `/api/v1/pharmacies/export?${new URLSearchParams(pharmacyParams(filters))}`;
  const money = (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
  const resetPage =
    <T,>(fn: (v: T) => void) =>
    (v: T) => {
      fn(v);
      setPage(1);
    };

  const columns: Column<PharmacyDto>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (p) => (
        <div>
          <Link href={`/pharmacies/${p.id}`} className="text-brand-700 font-medium hover:underline">
            {p.name}
          </Link>
          <div className="text-xs text-slate-500">
            {[p.ownerName, p.phone].filter(Boolean).join(" · ") || p.address}
          </div>
        </div>
      ),
    },
    {
      key: "territory",
      header: t("territory"),
      cell: (p) => (
        <span>
          <span className="font-mono text-slate-600">{p.territory.code}</span> {p.territory.name}
        </span>
      ),
    },
    {
      key: "status",
      header: t("status"),
      cell: (p) => <Badge tone={STATUS_TONE[p.status]}>{t(`statuses.${p.status}`)}</Badge>,
    },
    { key: "limit", header: t("creditLimit"), align: "right", cell: (p) => money(p.creditLimit) },
    {
      key: "due",
      header: t("dueAmount"),
      align: "right",
      cell: (p) =>
        overLimit(p) ? (
          <span className="inline-flex items-center gap-1 font-medium text-red-700">
            <AlertTriangle className="size-3.5" aria-hidden />
            <span className="sr-only">{t("overLimit")}</span>
            {money(p.dueAmount)}
          </span>
        ) : (
          money(p.dueAmount)
        ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <>
            <a href={exportHref} className={buttonClasses({ variant: "secondary" })} download>
              <Download className="size-4" aria-hidden />
              {t("export")}
            </a>
            {canCreate && (
              <Link href="/pharmacies/import" className={buttonClasses({ variant: "secondary" })}>
                <FileUp className="size-4" aria-hidden />
                {t("importCsv")}
              </Link>
            )}
            {canCreate && (
              <Link href="/pharmacies/new" className={buttonClasses()}>
                <Plus className="size-4" aria-hidden />
                {t("newPharmacy")}
              </Link>
            )}
          </>
        }
      />
      <div className="grid items-center gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="relative">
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
          aria-label={t("status")}
          value={status}
          onChange={(e) => resetPage(setStatus)(e.target.value as PharmacyStatus | "")}
          placeholder={t("allStatuses")}
          options={PHARMACY_STATUSES.map((s) => ({ value: s, label: t(`statuses.${s}`) }))}
        />
        <Select
          aria-label={t("territory")}
          value={territoryId}
          onChange={(e) => resetPage(setTerritoryId)(e.target.value)}
          placeholder={t("allTerritories")}
          options={(options?.territories ?? []).map((tr) => ({
            value: tr.id,
            label: `${tr.code} · ${tr.name}`,
          }))}
        />
        <Checkbox
          label={t("onlyOverLimit")}
          checked={onlyOverLimit}
          onChange={(e) => resetPage(setOnlyOverLimit)(e.target.checked)}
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
            getRowKey={(p) => p.id}
            loading={isFetching && !data}
            caption={t("title")}
            emptyMessage={options && !options.territories.length ? t("noTerritories") : undefined}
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
