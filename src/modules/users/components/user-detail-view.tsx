"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useGetAssignmentHistoryQuery } from "@/modules/assignments/api";
import { AssignmentPanel } from "@/modules/assignments/components/assignment-panel";
import { useRoleName } from "@/modules/roles/components/use-role-name";
import { useGetUserQuery } from "../api";
import { UserFormModal } from "./user-form-modal";

type Props = {
  userId: string;
  canUpdate: boolean;
  canAssignRoles: boolean;
  canReadOrg: boolean;
  canManageOrg: boolean;
  actorPermissions: readonly string[];
};

export function UserDetailView({
  userId,
  canUpdate,
  canAssignRoles,
  canReadOrg,
  canManageOrg,
  actorPermissions,
}: Props) {
  const t = useTranslations("usersPage");
  const tCommon = useTranslations("common");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const [editing, setEditing] = useState(false);
  const { data: user, error, isLoading } = useGetUserQuery(userId);
  const history = useGetAssignmentHistoryQuery(userId, { skip: !canReadOrg });

  const back = (
    <Link
      href="/users"
      className="inline-flex items-center gap-1 text-sm text-slate-600 hover:underline"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {tCommon("back")}
    </Link>
  );

  if (error || !user) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        {error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage(error)}
          </p>
        ) : (
          isLoading && <p className="text-sm text-slate-500">{tCommon("loading")}</p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {back}
      <PageHeader
        title={user.name}
        subtitle={
          <Badge tone={user.status === "ACTIVE" ? "brand" : "warning"}>
            {t(`status.${user.status}`)}
          </Badge>
        }
        actions={
          canUpdate && (
            <Button variant="secondary" onClick={() => setEditing(true)}>
              {t("edit")}
            </Button>
          )
        }
      />
      <dl className="grid gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-slate-500">{t("email")}</dt>
          <dd className="break-all text-slate-900">{user.email ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">{t("phone")}</dt>
          <dd className="text-slate-900">{user.phone ?? "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">{t("colRoles")}</dt>
          <dd className="mt-1 flex flex-wrap gap-1">
            {user.roles.length ? (
              user.roles.map((r) => <Badge key={r.id}>{roleName(r)}</Badge>)
            ) : (
              <span className="text-slate-400">{t("noRoles")}</span>
            )}
          </dd>
        </div>
      </dl>
      {canReadOrg &&
        (history.error ? (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage(history.error)}
          </p>
        ) : (
          (["TERRITORY", "MANAGER"] as const).map((kind) => (
            <AssignmentPanel
              key={kind}
              userId={userId}
              kind={kind}
              history={history.data}
              loading={history.isLoading}
              canManage={canManageOrg}
              userDisabled={user.status === "DISABLED"}
            />
          ))
        ))}
      {editing && (
        <UserFormModal
          user={user}
          canAssignRoles={canAssignRoles}
          actorPermissions={actorPermissions}
          onClose={() => setEditing(false)}
        />
      )}
    </div>
  );
}
