"use client";

import { skipToken } from "@reduxjs/toolkit/query";
import { Copy, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Button, buttonClasses } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PERMISSIONS } from "@/lib/permissions";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateRoleMutation,
  useDeleteRoleMutation,
  useGetRoleQuery,
  useUpdateRoleMutation,
} from "../api";
import { roleInputSchema, type RoleDto } from "../schema";
import { PermissionPicker } from "./permission-picker";
import { useRoleName } from "./use-role-name";

type Props = {
  /** Edit/view this role. */
  roleId?: string;
  /** Create: prefill from this role (Duplicate). */
  fromRoleId?: string;
  canManage: boolean;
  /** The current user's permissions: the only ones they may grant. */
  actorPermissions: readonly string[];
};

/** Loads the role (or the role being duplicated), then renders the form. */
export function RoleBuilder({ roleId, fromRoleId, canManage, actorPermissions }: Props) {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const sourceId = roleId ?? fromRoleId;
  const { data, isLoading, error } = useGetRoleQuery(sourceId ?? skipToken);

  if (sourceId && isLoading) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  if (sourceId && error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  return (
    <RoleForm
      key={data?.id ?? "new"}
      role={roleId ? data : undefined}
      template={fromRoleId ? data : undefined}
      canManage={canManage}
      actorPermissions={actorPermissions}
    />
  );
}

function RoleForm({
  role,
  template,
  canManage,
  actorPermissions,
}: {
  role?: RoleDto;
  template?: RoleDto;
  canManage: boolean;
  actorPermissions: readonly string[];
}) {
  const t = useTranslations("rolesPage");
  const tCommon = useTranslations("common");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const router = useRouter();

  const [name, setName] = useState(
    role ? role.name : template ? t("copyOf", { name: roleName(template) }) : "",
  );
  const [description, setDescription] = useState(role?.description ?? template?.description ?? "");
  const [permissions, setPermissions] = useState<Set<string>>(
    () => new Set(role?.permissions ?? template?.permissions ?? []),
  );
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [createRole, createState] = useCreateRoleMutation();
  const [updateRole, updateState] = useUpdateRoleMutation();
  const [deleteRole, deleteState] = useDeleteRoleMutation();

  const grantable = useMemo(() => new Set(actorPermissions), [actorPermissions]);
  const readOnly = !canManage || Boolean(role?.isSystem);
  const saving = createState.isLoading || updateState.isLoading;
  const saveError = createState.error ?? updateState.error;
  const isNameConflict = isApiQueryError(saveError) && saveError.data.code === "CONFLICT";

  const title = role ? (readOnly ? roleName(role) : t("editTitle")) : t("createTitle");

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { name, description: description || null, permissions: [...permissions] };
    const parsed = roleInputSchema.safeParse(body);
    if (!parsed.success) {
      setNameError(t("nameInvalid"));
      return;
    }
    setNameError(null);
    const result = role ? await updateRole({ id: role.id, body }) : await createRole(body);
    if (!("error" in result)) router.push("/roles");
  };

  const onDelete = async () => {
    if (!role) return;
    const result = await deleteRole(role.id);
    if (!("error" in result)) router.push("/roles");
  };

  const deleteError = deleteState.error;
  const deleteMessage =
    isApiQueryError(deleteError) && deleteError.data.code === "CONFLICT"
      ? t("deleteInUse")
      : errorMessage(deleteError);

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-6" noValidate>
      <PageHeader
        title={title}
        actions={
          <>
            {role && canManage && (
              <Link
                href={`/roles/new?from=${role.id}`}
                className={buttonClasses({ variant: "secondary" })}
              >
                <Copy className="size-4" aria-hidden />
                {t("duplicate")}
              </Link>
            )}
            {role && !readOnly && (
              <Button variant="danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 className="size-4" aria-hidden />
                {tCommon("delete")}
              </Button>
            )}
          </>
        }
      />

      {role?.isSystem && (
        <p className="rounded-md bg-slate-100 px-3 py-2 text-sm text-slate-700">
          {t("systemReadOnly")}
        </p>
      )}

      <section className="grid max-w-2xl gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:grid-cols-2">
        <Input
          label={t("name")}
          value={readOnly && role ? roleName(role) : name}
          onChange={(e) => setName(e.target.value)}
          error={nameError ?? (isNameConflict ? t("nameTaken") : undefined)}
          readOnly={readOnly}
          maxLength={60}
          required
        />
        <Input
          label={t("description")}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          readOnly={readOnly}
          maxLength={200}
        />
      </section>

      <section className="flex flex-col gap-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">{t("permissionsTitle")}</h2>
          <span className="text-sm text-slate-600" aria-live="polite">
            {t("selectedCount", { count: permissions.size, total: PERMISSIONS.length })}
          </span>
        </div>
        <PermissionPicker
          value={permissions}
          onChange={setPermissions}
          grantable={grantable}
          readOnly={readOnly}
        />
      </section>

      {saveError && !isNameConflict && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(saveError)}
        </p>
      )}

      <div className="sticky bottom-0 -mx-4 flex gap-2 border-t border-slate-200 bg-slate-50/95 px-4 py-3 md:-mx-6 md:px-6">
        {!readOnly && (
          <Button type="submit" loading={saving}>
            {t("save")}
          </Button>
        )}
        <Link href="/roles" className={buttonClasses({ variant: "ghost" })}>
          {readOnly ? tCommon("back") : tCommon("cancel")}
        </Link>
      </div>

      {role && (
        <Modal
          open={confirmDelete}
          onClose={() => setConfirmDelete(false)}
          title={t("deleteTitle")}
          size="sm"
          footer={
            <>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>
                {tCommon("cancel")}
              </Button>
              <Button variant="danger" loading={deleteState.isLoading} onClick={onDelete}>
                {tCommon("delete")}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm text-slate-700">
            <p>{t("deleteConfirm", { name: role.name })}</p>
            {deleteError && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
                {deleteMessage}
              </p>
            )}
          </div>
        </Modal>
      )}
    </form>
  );
}
