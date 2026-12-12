"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { Table, type Column } from "@/components/ui/table";
import { PageHeader } from "@/components/layout/page-header";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useListRolesQuery } from "../api";
import type { RoleDto } from "../schema";
import { useRoleName } from "./use-role-name";

export function RolesList({ canManage }: { canManage: boolean }) {
  const t = useTranslations("rolesPage");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const { data = [], isLoading, error } = useListRolesQuery();

  const columns: Column<RoleDto>[] = [
    {
      key: "name",
      header: t("colName"),
      cell: (r) => (
        <Link href={`/roles/${r.id}`} className="text-brand-700 font-medium hover:underline">
          {roleName(r)}
        </Link>
      ),
    },
    {
      key: "type",
      header: t("colType"),
      cell: (r) => (
        <Badge tone={r.isSystem ? "neutral" : "brand"}>
          {r.isSystem ? t("system") : t("custom")}
        </Badge>
      ),
    },
    {
      key: "permissions",
      header: t("colPermissions"),
      align: "right",
      cell: (r) => <Num value={r.permissions.length} />,
    },
    {
      key: "users",
      header: t("colUsers"),
      align: "right",
      cell: (r) => <Num value={r.userCount} />,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={t("title")}
        subtitle={t("subtitle")}
        actions={
          canManage && (
            <Link href="/roles/new" className={buttonClasses()}>
              <Plus className="size-4" aria-hidden />
              {t("newRole")}
            </Link>
          )
        }
      />
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : (
        <Table
          columns={columns}
          rows={data}
          getRowKey={(r) => r.id}
          loading={isLoading}
          caption={t("title")}
        />
      )}
    </div>
  );
}
