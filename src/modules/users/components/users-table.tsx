"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Pagination } from "@/components/ui/pagination";
import { Table, type Column } from "@/components/ui/table";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useRoleName } from "@/modules/roles/components/use-role-name";
import { useListUsersQuery } from "../api";
import type { UserListItem } from "../schema";
import { AssignRolesModal } from "./assign-roles-modal";

const PAGE_SIZE = 20;

type Props = { actorId: string; canAssign: boolean; actorPermissions: readonly string[] };

export function UsersTable({ actorId, canAssign, actorPermissions }: Props) {
  const t = useTranslations("usersPage");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<UserListItem | null>(null);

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
  });

  const columns: Column<UserListItem>[] = [
    {
      key: "name",
      header: t("colName"),
      cell: (u) => (
        <div>
          <div className="font-medium text-slate-900">{u.name}</div>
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
  if (canAssign) {
    columns.push({
      key: "actions",
      header: <span className="sr-only">{t("assignRoles")}</span>,
      align: "right",
      cell: (u) => (
        <Button
          variant="secondary"
          size="sm"
          disabled={u.id === actorId}
          title={u.id === actorId ? t("ownRoles") : undefined}
          onClick={() => setEditing(u)}
        >
          {t("assignRoles")}
        </Button>
      ),
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="relative max-w-sm">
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
    </div>
  );
}
