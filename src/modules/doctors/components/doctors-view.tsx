"use client";

import { Download, FileUp, MapPin, Plus, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { cleanParams, useGetDoctorOptionsQuery, useListDoctorsQuery } from "../api";
import { DOCTOR_CLASSES, type DoctorClass, type DoctorDto } from "../schema";

const PAGE_SIZE = 20;
const CLASS_TONE = { A: "brand", B: "warning", C: "neutral" } as const;

export function DoctorsView({ canCreate }: { canCreate: boolean }) {
  const t = useTranslations("doctorsPage");
  const errorMessage = useApiErrorMessage();
  const { data: options } = useGetDoctorOptionsQuery();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [filters, setFilters] = useState({ doctorClass: "", specialty: "", territoryId: "" });
  const [page, setPage] = useState(1);

  // Debounce search; a new search starts at page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const params = {
    q,
    doctorClass: (filters.doctorClass || undefined) as DoctorClass | undefined,
    specialty: filters.specialty,
    territoryId: filters.territoryId,
  };
  const { data, isFetching, error } = useListDoctorsQuery({ page, pageSize: PAGE_SIZE, ...params });
  const exportHref = `/api/v1/doctors/export?${new URLSearchParams(
    cleanParams(params) as Record<string, string>,
  )}`;

  const setFilter = (key: keyof typeof filters, value: string) => {
    setFilters((f) => ({ ...f, [key]: value }));
    setPage(1);
  };

  const columns: Column<DoctorDto>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (d) => (
        <div>
          <Link href={`/doctors/${d.id}`} className="text-brand-700 font-medium hover:underline">
            {d.name}
          </Link>
          <div className="text-xs text-slate-500">{d.degree}</div>
        </div>
      ),
    },
    { key: "specialty", header: t("specialty"), cell: (d) => d.specialty },
    {
      key: "class",
      header: t("class"),
      cell: (d) => <Badge tone={CLASS_TONE[d.doctorClass]}>{d.doctorClass}</Badge>,
    },
    {
      key: "territory",
      header: t("territory"),
      cell: (d) => (
        <span>
          <span className="font-mono text-slate-600">{d.territory.code}</span> {d.territory.name}
        </span>
      ),
    },
    {
      key: "chambers",
      header: t("chambers"),
      align: "right",
      cell: (d) => (
        <span className="inline-flex items-center gap-1">
          <MapPin className="size-3.5 text-slate-400" aria-hidden />
          {d.chambers.length}
        </span>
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
              <Link href="/doctors/import" className={buttonClasses({ variant: "secondary" })}>
                <FileUp className="size-4" aria-hidden />
                {t("importCsv")}
              </Link>
            )}
            {canCreate && (
              <Link href="/doctors/new" className={buttonClasses()}>
                <Plus className="size-4" aria-hidden />
                {t("newDoctor")}
              </Link>
            )}
          </>
        }
      />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
          aria-label={t("class")}
          value={filters.doctorClass}
          onChange={(e) => setFilter("doctorClass", e.target.value)}
          placeholder={t("allClasses")}
          options={DOCTOR_CLASSES.map((c) => ({ value: c, label: t("classLabel", { class: c }) }))}
        />
        <Select
          aria-label={t("specialty")}
          value={filters.specialty}
          onChange={(e) => setFilter("specialty", e.target.value)}
          placeholder={t("allSpecialties")}
          options={(options?.specialties ?? []).map((s) => ({ value: s, label: s }))}
        />
        <Select
          aria-label={t("territory")}
          value={filters.territoryId}
          onChange={(e) => setFilter("territoryId", e.target.value)}
          placeholder={t("allTerritories")}
          options={(options?.territories ?? []).map((tr) => ({
            value: tr.id,
            label: `${tr.code} · ${tr.name}`,
          }))}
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
            getRowKey={(d) => d.id}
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
