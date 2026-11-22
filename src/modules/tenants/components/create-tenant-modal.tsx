"use client";

import { Check, Copy } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useCreateTenantMutation } from "../api";
import { slugify, tenantCreateSchema, type TenantCreated } from "../schema";

type FieldErrors = Partial<Record<"name" | "slug" | "adminName" | "adminEmail", string>>;

export function CreateTenantModal({ onClose }: { onClose: () => void }) {
  const t = useTranslations("tenantsPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [createTenant, { isLoading, error }] = useCreateTenantMutation();
  const [form, setForm] = useState({ name: "", slug: "", adminName: "", adminEmail: "" });
  const [slugEdited, setSlugEdited] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [created, setCreated] = useState<TenantCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const set = (key: keyof typeof form, value: string) =>
    setForm((f) => ({
      ...f,
      [key]: value,
      ...(key === "name" && !slugEdited && { slug: slugify(value) }),
    }));

  const conflictField =
    isApiQueryError(error) && error.data.code === "CONFLICT"
      ? ((error.data as { details?: { field?: string } }).details?.field ?? null)
      : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name,
      slug: form.slug,
      admin: { name: form.adminName, email: form.adminEmail },
    };
    const parsed = tenantCreateSchema.safeParse(body);
    if (!parsed.success) {
      const next: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const [first, second] = issue.path;
        if (first === "name") next.name = t("errors.name");
        if (first === "slug")
          next.slug = t(issue.message === "reserved_slug" ? "errors.slugReserved" : "errors.slug");
        if (first === "admin" && second === "name") next.adminName = t("errors.name");
        if (first === "admin" && second === "email") next.adminEmail = t("errors.email");
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const result = await createTenant(body);
    if ("data" in result && result.data) setCreated(result.data);
  };

  if (created) {
    const copy = async () => {
      await navigator.clipboard.writeText(
        `${created.admin.email}\n${created.admin.temporaryPassword}`,
      );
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
          <p className="text-slate-700">{t("createdBody", { name: created.tenant.name })}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg bg-slate-50 p-4">
            <dt className="text-slate-500">{t("adminEmail")}</dt>
            <dd className="font-mono break-all">{created.admin.email}</dd>
            <dt className="text-slate-500">{t("tempPassword")}</dt>
            <dd className="font-mono break-all">{created.admin.temporaryPassword}</dd>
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
      title={t("createTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="create-tenant" loading={isLoading}>
            {t("create")}
          </Button>
        </>
      }
    >
      <form id="create-tenant" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {error && !conflictField && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {errorMessage(error)}
          </p>
        )}
        <Input
          label={t("name")}
          value={form.name}
          onChange={(e) => set("name", e.target.value)}
          error={errors.name}
          required
          autoFocus
        />
        <Input
          label={t("slug")}
          hint={t("slugHint")}
          value={form.slug}
          onChange={(e) => {
            setSlugEdited(true);
            set("slug", e.target.value.toLowerCase());
          }}
          error={errors.slug ?? (conflictField === "slug" ? t("errors.slugTaken") : undefined)}
          required
        />
        <fieldset className="flex flex-col gap-4 border-t border-slate-200 pt-4">
          <legend className="mb-2 text-sm font-semibold text-slate-900">{t("adminSection")}</legend>
          <Input
            label={t("adminName")}
            value={form.adminName}
            onChange={(e) => set("adminName", e.target.value)}
            error={errors.adminName}
            required
          />
          <Input
            type="email"
            label={t("adminEmail")}
            value={form.adminEmail}
            onChange={(e) => set("adminEmail", e.target.value)}
            error={
              errors.adminEmail ??
              (conflictField === "adminEmail" ? t("errors.emailTaken") : undefined)
            }
            required
          />
        </fieldset>
      </form>
    </Modal>
  );
}
