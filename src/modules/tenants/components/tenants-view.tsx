"use client";

import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { STATE_TONE } from "@/modules/platform/components/common";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListTenantsQuery, useSetTenantStatusMutation } from "../api";
import { TENANT_STATUSES, type TenantDto, type TenantStatus } from "../schema";
import { CreateTenantModal } from "./create-tenant-modal";

const PAGE_SIZE = 20;

export function TenantsView() {
  const t = useTranslations("tenantsPage");
  const tCommon = useTranslations("common");
  const tState = useTranslations("billing.state");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<TenantStatus | "">("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [toggling, setToggling] = useState<TenantDto | null>(null);
  const [setTenantStatus, statusState] = useSetTenantStatusMutation();

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isFetching, error } = useListTenantsQuery({
    page,
    pageSize: PAGE_SIZE,
    q: q || undefined,
    status: status || undefined,
  });

  const nextStatus = (tenant: TenantDto): TenantStatus =>
    tenant.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";

  const confirmToggle = async () => {
    if (!toggling) return;
    const result = await setTenantStatus({ id: toggling.id, status: nextStatus(toggling) });
    if (!("error" in result)) setToggling(null);
  };

  const columns: Column<TenantDto>[] = [
    {
      key: "name",
      header: t("colName"),
      cell: (x) => (
        <div>
          <Link
            href={`/super/tenants/${x.id}`}
            className="text-brand-700 font-medium hover:underline"
          >
            {x.name}
          </Link>
          <div className="font-mono text-xs text-slate-500">{x.slug}</div>
        </div>
      ),
    },
    {
      key: "status",
      header: t("colStatus"),
      cell: (x) => (
        <Badge tone={x.status === "ACTIVE" ? "brand" : "danger"}>{t(`status.${x.status}`)}</Badge>
      ),
    },
    {
      key: "plan",
      header: t("colPlan"),
      cell: (x) => (
        <span className="flex flex-wrap items-center gap-2">
          {x.plan?.name ?? tState("FREE")}
          {x.plan && x.plan.state !== "ACTIVE" && (
            <Badge tone={STATE_TONE[x.plan.state]}>{tState(x.plan.state)}</Badge>
          )}
        </span>
      ),
    },
    {
      key: "users",
      header: t("colUsers"),
      align: "right",
      cell: (x) => format.number(x.userCount),
    },
    { key: "mpos", header: t("colMpos"), align: "right", cell: (x) => format.number(x.mpoCount) },
    {
      key: "created",
      header: t("colCreated"),
      cell: (x) => format.dateTime(new Date(x.createdAt), { dateStyle: "medium" }),
    },
    {
      key: "actions",
      header: <span className="sr-only">{t("colActions")}</span>,
      align: "right",
      cell: (x) => (
        <Button
          variant={x.status === "ACTIVE" ? "secondary" : "primary"}
          size="sm"
          onClick={() => setToggling(x)}
        >
          {x.status === "ACTIVE" ? t("suspend") : t("activate")}
        </Button>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            {t("newTenant")}
          </Button>
        }
      />
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full max-w-sm">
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
        <div className="w-44">
          <Select
            aria-label={t("colStatus")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as TenantStatus | "");
              setPage(1);
            }}
            placeholder={t("allStatuses")}
            options={TENANT_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
          />
        </div>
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
            getRowKey={(x) => x.id}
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

      {creating && <CreateTenantModal onClose={() => setCreating(false)} />}
      {toggling && (
        <Modal
          open
          size="sm"
          onClose={() => setToggling(null)}
          title={toggling.status === "ACTIVE" ? t("suspendTitle") : t("activateTitle")}
          footer={
            <>
              <Button variant="ghost" onClick={() => setToggling(null)}>
                {tCommon("cancel")}
              </Button>
              <Button
                variant={toggling.status === "ACTIVE" ? "danger" : "primary"}
                loading={statusState.isLoading}
                onClick={confirmToggle}
              >
                {toggling.status === "ACTIVE" ? t("suspend") : t("activate")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>
              {toggling.status === "ACTIVE"
                ? t("suspendConfirm", { name: toggling.name })
                : t("activateConfirm", { name: toggling.name })}
            </p>
            {statusState.error && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
                {errorMessage(statusState.error)}
              </p>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
