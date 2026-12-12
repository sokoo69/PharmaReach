"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useListRolesQuery } from "@/modules/roles/api";
import { useRoleName } from "@/modules/roles/components/use-role-name";
import { useCreateUserMutation, useUpdateUserMutation } from "../api";
import {
  USER_STATUSES,
  userCreateSchema,
  type UserCreated,
  type UserListItem,
  type UserStatus,
} from "../schema";

type Props = {
  /** Omit to create a user. */
  user?: UserListItem;
  canAssignRoles: boolean;
  actorPermissions: readonly string[];
  onClose: () => void;
};
type FieldErrors = Partial<Record<"name" | "email" | "phone", string>>;
type ErrorDetails = { field?: string | null; reason?: string };

export function UserFormModal({ user, canAssignRoles, actorPermissions, onClose }: Props) {
  const t = useTranslations("usersPage");
  const tCommon = useTranslations("common");
  const tRoles = useTranslations("rolesPage");
  const roleName = useRoleName();
  const errorMessage = useApiErrorMessage();
  const [create, createState] = useCreateUserMutation();
  const [update, updateState] = useUpdateUserMutation();
  const { isLoading, error } = user ? updateState : createState;
  const { data: roles = [] } = useListRolesQuery(undefined, { skip: !!user || !canAssignRoles });

  const [form, setForm] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    status: (user?.status ?? "ACTIVE") as UserStatus,
  });
  const [roleIds, setRoleIds] = useState<Set<string>>(new Set());
  const [errors, setErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<UserCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const held = useMemo(() => new Set(actorPermissions), [actorPermissions]);
  const set = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  const details: ErrorDetails | null = isApiQueryError(error)
    ? ((error.data as { details?: ErrorDetails }).details ?? null)
    : null;
  const takenField = details?.reason === "contact_taken" ? (details.field ?? "email") : null;
  const serverError =
    details?.reason === "own_status"
      ? t("errors.ownStatus")
      : details?.reason === "higher_privilege"
        ? t("errors.higherPrivilege")
        : details?.reason === "contact_taken" && !details.field
          ? t("errors.contactTaken")
          : error && !takenField
            ? errorMessage(error)
            : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...form, roleIds: [...roleIds] };
    const parsed = userCreateSchema.safeParse(body);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "name") next.name = t("errors.name");
        if (field === "phone") next.phone = t("errors.phone");
        if (field === "email") {
          next.email = t(
            issue.message === "contact_required" ? "errors.contactRequired" : "errors.email",
          );
        }
      }
      setErrors(next);
      return;
    }
    setErrors({});
    if (user) {
      const result = await update({ id: user.id, body: form });
      if ("data" in result) onClose();
      return;
    }
    const result = await create(body);
    if (!("data" in result) || !result.data) return;
    if (result.data.temporaryPassword) setCreated(result.data);
    else onClose();
  };

  if (created?.temporaryPassword) {
    const copy = async () => {
      await navigator.clipboard.writeText(`${created.user.email}\n${created.temporaryPassword}`);
      setCopied(true);
    };
    return (
      <Modal
        open
        onClose={onClose}
        title={t("createdTitle")}
        footer={<Button onClick={onClose}>{tCommon("close")}</Button>}
      >
        <div className="flex flex-col gap-4 text-sm">
          <p className="text-slate-700">{t("createdBody", { name: created.user.name })}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-4">
            <dt className="text-slate-500">{t("email")}</dt>
            <dd className="font-mono break-all">{created.user.email}</dd>
            <dt className="text-slate-500">{t("tempPassword")}</dt>
            <dd className="font-mono break-all">{created.temporaryPassword}</dd>
          </dl>
          <p className="text-amber-800">{t("passwordOnce")}</p>
          <Button variant="secondary" onClick={copy} className="self-start">
            {copied ? (
              <Check className="size-4" aria-hidden />
            ) : (
              <Copy className="size-4" aria-hidden />
            )}
            {copied ? t("copied") : t("copy")}
          </Button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? t("editTitle", { name: user.name }) : t("createTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="user-form" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {serverError && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {serverError}
          </p>
        )}
        <Input
          label={t("name")}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          error={errors.name}
          maxLength={80}
          required
          autoFocus
        />
        <Input
          type="email"
          label={t("email")}
          hint={t("emailHint")}
          value={form.email}
          onChange={(e) => set("email", e.target.value)}
          error={errors.email ?? (takenField === "email" ? t("errors.emailTaken") : undefined)}
          maxLength={120}
        />
        <Input
          type="tel"
          inputMode="tel"
          label={t("phone")}
          hint={t("phoneHint")}
          // ui-text-ok: the shape of a phone number
          placeholder="01XXXXXXXXX"
          value={form.phone}
          onChange={(e) => set("phone", e.target.value)}
          error={errors.phone ?? (takenField === "phone" ? t("errors.phoneTaken") : undefined)}
          maxLength={20}
        />
        <Select
          label={t("colStatus")}
          hint={t("statusHint")}
          value={form.status}
          onChange={(e) => set("status", e.target.value)}
          options={USER_STATUSES.map((s) => ({ value: s, label: t(`status.${s}`) }))}
        />
        {!user && canAssignRoles && (
          <fieldset className="flex flex-col gap-3 border-t border-slate-200 pt-4">
            <legend className="mb-2 text-sm font-semibold text-slate-900">{t("colRoles")}</legend>
            <div className="flex max-h-56 flex-col gap-3 overflow-y-auto">
              {roles.map((role) => {
                const allowed = role.permissions.every((p) => held.has(p));
                return (
                  <Checkbox
                    key={role.id}
                    label={roleName(role)}
                    hint={allowed ? undefined : tRoles("notGrantable")}
                    disabled={!allowed}
                    checked={roleIds.has(role.id)}
                    onChange={(e) =>
                      setRoleIds((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) next.add(role.id);
                        else next.delete(role.id);
                        return next;
                      })
                    }
                  />
                );
              })}
            </div>
          </fieldset>
        )}
      </form>
    </Modal>
  );
}
