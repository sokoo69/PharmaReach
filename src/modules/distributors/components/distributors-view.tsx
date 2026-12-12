"use client";

import { Plus, Search, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useListDepotsQuery } from "@/modules/depots/api";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateDistributorMutation,
  useDeleteDistributorMutation,
  useListDistributorsQuery,
  useUpdateDistributorMutation,
} from "../api";
import {
  DISTRIBUTOR_STATUSES,
  distributorInputSchema,
  type DistributorDto,
  type DistributorStatus,
} from "../schema";

import { PortalUsers } from "./portal-users";

const PAGE_SIZE = 20;

/** Distributors of the user's depots (Depot Manager: own depot only). */
export function DistributorsView({ canManage }: { canManage: boolean }) {
  const t = useTranslations("distributorsPage");
  const errorMessage = useApiErrorMessage();
  const { data: depots } = useListDepotsQuery({});
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [depotId, setDepotId] = useState("");
  const [status, setStatus] = useState<DistributorStatus | "">("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<DistributorDto | "new" | null>(null);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isFetching, error } = useListDistributorsQuery({
    page,
    pageSize: PAGE_SIZE,
    q,
    depotId,
    status: status || undefined,
  });

  const columns: Column<DistributorDto>[] = [
    {
      key: "name",
      header: t("name"),
      cell: (d) =>
        canManage ? (
          <button
            type="button"
            onClick={() => setEditing(d)}
            className="text-brand-700 text-left font-medium hover:underline"
          >
            <span className="font-mono text-slate-500">{d.code}</span> {d.name}
          </button>
        ) : (
          <span className="font-medium">
            <span className="font-mono text-slate-500">{d.code}</span> {d.name}
          </span>
        ),
    },
    {
      key: "contact",
      header: t("contact"),
      cell: (d) => [d.ownerName, d.phone].filter(Boolean).join(" · ") || "—",
    },
    { key: "depot", header: t("depot"), cell: (d) => `${d.depot.code} · ${d.depot.name}` },
    {
      key: "status",
      header: t("status"),
      cell: (d) => (
        <Badge tone={d.status === "ACTIVE" ? "brand" : "neutral"}>
          {t(`statuses.${d.status}`)}
        </Badge>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canManage && (
            <Button onClick={() => setEditing("new")} disabled={!depots?.length}>
              <Plus className="size-4" aria-hidden />
              {t("newDistributor")}
            </Button>
          )
        }
      />
      <div className="grid items-center gap-3 sm:grid-cols-3">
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
          aria-label={t("depot")}
          value={depotId}
          onChange={(e) => {
            setDepotId(e.target.value);
            setPage(1);
          }}
          placeholder={t("allDepots")}
          options={(depots ?? []).map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }))}
        />
        <Select
          aria-label={t("status")}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as DistributorStatus | "");
            setPage(1);
          }}
          placeholder={t("allStatuses")}
          options={DISTRIBUTOR_STATUSES.map((s) => ({ value: s, label: t(`statuses.${s}`) }))}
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
            emptyMessage={depots && !depots.length ? t("noDepots") : undefined}
          />
          <Pagination
            page={page}
            pageSize={PAGE_SIZE}
            total={data?.meta.total ?? 0}
            onPageChange={setPage}
          />
        </>
      )}
      {editing && depots && (
        <DistributorModal
          distributor={editing === "new" ? null : editing}
          depots={depots}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function DistributorModal({
  distributor,
  depots,
  onClose,
}: {
  distributor: DistributorDto | null;
  depots: { id: string; code: string; name: string }[];
  onClose: () => void;
}) {
  const t = useTranslations("distributorsPage");
  const tCommon = useTranslations("common");
  const generic = useApiErrorMessage();
  const [create, createState] = useCreateDistributorMutation();
  const [update, updateState] = useUpdateDistributorMutation();
  const [remove, removeState] = useDeleteDistributorMutation();
  const state = distributor ? updateState : createState;
  const [form, setForm] = useState({
    code: distributor?.code ?? "",
    name: distributor?.name ?? "",
    ownerName: distributor?.ownerName ?? "",
    phone: distributor?.phone ?? "",
    address: distributor?.address ?? "",
    depotId: distributor?.depot.id ?? (depots.length === 1 ? depots[0].id : ""),
    status: (distributor?.status ?? "ACTIVE") as DistributorStatus,
  });
  const [invalid, setInvalid] = useState<Set<string>>(new Set());
  const err = state.error ?? removeState.error;
  const message = err
    ? apiErrorReason(err) === "code_taken"
      ? t("errors.code_taken")
      : generic(err)
    : null;
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = distributorInputSchema.safeParse(form);
    if (!parsed.success) {
      setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
      return;
    }
    setInvalid(new Set());
    const res = distributor ? await update({ id: distributor.id, body: form }) : await create(form);
    if ("data" in res) onClose();
  };
  const text = (key: "code" | "name" | "ownerName" | "phone" | "address", extra: object = {}) => (
    <Input
      label={t(key)}
      value={form[key]}
      onChange={(e) => set(key, e.target.value)}
      error={invalid.has(key) ? t(`invalid.${key}`) : undefined}
      {...extra}
    />
  );
  return (
    <Modal
      open
      onClose={onClose}
      title={distributor ? t("editTitle") : t("newDistributor")}
      footer={
        <>
          {distributor && (
            <Button
              variant="danger"
              className="mr-auto"
              loading={removeState.isLoading}
              onClick={async () => {
                if (!window.confirm(t("deleteConfirm", { name: distributor.name }))) return;
                const res = await remove(distributor.id);
                if ("data" in res) onClose();
              }}
            >
              <Trash2 className="size-4" aria-hidden />
              {tCommon("delete")}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="distributor-form" loading={state.isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="distributor-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {message && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {message}
          </p>
        )}
        {text("code", { maxLength: 20 })}
        {text("name", { maxLength: 120 })}
        {text("ownerName", { maxLength: 120 })}
        {text("phone", { inputMode: "tel", maxLength: 20 })}
        {text("address", { maxLength: 300 })}
        <Select
          label={t("depot")}
          value={form.depotId}
          onChange={(e) => set("depotId", e.target.value)}
          placeholder={tCommon("selectPlaceholder")}
          error={invalid.has("depotId") ? t("invalid.depotId") : undefined}
          options={depots.map((d) => ({ value: d.id, label: `${d.code} · ${d.name}` }))}
        />
        <Select
          label={t("status")}
          value={form.status}
          onChange={(e) => set("status", e.target.value)}
          options={DISTRIBUTOR_STATUSES.map((s) => ({ value: s, label: t(`statuses.${s}`) }))}
        />
      </form>
      {distributor && <PortalUsers distributorId={distributor.id} />}
    </Modal>
  );
}
