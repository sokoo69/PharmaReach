"use client";

import { Plus, Search } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useRoleName } from "@/modules/roles/components/use-role-name";
import { useListUsersQuery } from "../api";
import { USER_STATUSES, type UserListItem, type UserStatus } from "../schema";
import { AssignRolesModal } from "./assign-roles-modal";
import { UserFormModal } from "./user-form-modal";

const PAGE_SIZE = 20;

type Props = {
  actorId: string;
  canAssign: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  actorPermissions: readonly string[];
};

export function UsersTable({ actorId, canAssign, canCreate, canUpdate, actorPermissions }: Props) {
  const t = useTranslations("usersPage");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<UserStatus | "">("");
  const [editing, setEditing] = useState<UserListItem | null>(null);
  /** null = closed, "new" = create, else the user being edited. */
  const [form, setForm] = useState<UserListItem | "new" | null>(null);

  // Debounce search; a new search starts at page 1.
  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [search]);

  const { data, isFetching, error } = useListUsersQuery({
    page,
    pageSize: PAGE_SIZE,
    q: q || undefined,
    status: status || undefined,
  });

  const columns: Column<UserListItem>[] = [
    {
      key: "name",
      header: t("colName"),
      cell: (u) => (
        <div>
          <Link href={`/users/${u.id}`} className="text-brand-700 font-medium hover:underline">
            {u.name}
          </Link>
          {u.email && <div className="text-xs text-slate-500">{u.email}</div>}
        </div>
      ),
    },
    { key: "phone", header: t("colPhone"), cell: (u) => u.phone ?? "—" },
    {
      key: "roles",
      header: t("colRoles"),
      cell: (u) =>
        u.roles.length ? (
          <div className="flex flex-wrap gap-1">
            {u.roles.map((r) => (
              <Badge key={r.id}>{roleName(r)}</Badge>
            ))}
          </div>
        ) : (
          <span className="text-slate-400">{t("noRoles")}</span>
        ),
    },
    {
      key: "status",
      header: t("colStatus"),
      cell: (u) => (
        <Badge tone={u.status === "ACTIVE" ? "brand" : "warning"}>{t(`status.${u.status}`)}</Badge>
      ),
    },
  ];
  if (canAssign || canUpdate) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">{t("actions")}</span>,
      align: "right",
      cell: (u) => (
        <div className="flex justify-end gap-2">
          {canUpdate && (
            <Button variant="secondary" size="sm" onClick={() => setForm(u)}>
              {t("edit")}
            </Button>
          )}
          {canAssign && (
            <Button
              variant="secondary"
              size="sm"
              disabled={u.id === actorId}
              title={u.id === actorId ? t("ownRoles") : undefined}
              onClick={() => setEditing(u)}
            >
              {t("assignRoles")}
            </Button>
          )}
        </div>
      ),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canCreate && (
            <Button onClick={() => setForm("new")}>
              <Plus className="size-4" aria-hidden />
              {t("newUser")}
            </Button>
          )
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
        <div className="w-full sm:w-48">
          <Select
            aria-label={t("colStatus")}
            value={status}
            onChange={(e) => {
              setStatus(e.target.value as UserStatus | "");
              setPage(1);
            }}
            placeholder={t("allStatuses")}
            options={USER_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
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
            getRowKey={(u) => u.id}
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
      {editing && (
        <AssignRolesModal
          user={editing}
          actorPermissions={actorPermissions}
          onClose={() => setEditing(null)}
        />
      )}
      {form && (
        <UserFormModal
          user={form === "new" ? undefined : form}
          canAssignRoles={canAssign}
          actorPermissions={actorPermissions}
          onClose={() => setForm(null)}
        />
      )}
    </div>
  );
}
