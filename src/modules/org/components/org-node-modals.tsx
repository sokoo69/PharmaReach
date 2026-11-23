"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import {
  useCreateOrgNodeMutation,
  useDeleteOrgNodeMutation,
  useUpdateOrgNodeMutation,
} from "../api";
import { orgNodeUpdateSchema, type OrgNodeDto, type OrgNodeType } from "../schema";

/** `reason` from the error details the org service sends (code_taken, has_children, ...). */
function errorReason(error: unknown): string | null {
  if (!isApiQueryError(error)) return null;
  return (error.data as { details?: { reason?: string } }).details?.reason ?? null;
}

function ErrorBanner({ children }: { children: string | null }) {
  if (!children) return null;
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {children}
    </p>
  );
}

export type NodeFormTarget =
  | { mode: "create"; type: OrgNodeType; parent: OrgNodeDto | null }
  | { mode: "edit"; node: OrgNodeDto };

export function OrgNodeFormModal({
  target,
  onClose,
}: {
  target: NodeFormTarget;
  onClose: () => void;
}) {
  const t = useTranslations("orgPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [create, createState] = useCreateOrgNodeMutation();
  const [update, updateState] = useUpdateOrgNodeMutation();
  const { isLoading, error } = target.mode === "create" ? createState : updateState;

  const initial = target.mode === "edit" ? target.node : null;
  const type = target.mode === "edit" ? target.node.type : target.type;
  const [form, setForm] = useState({ code: initial?.code ?? "", name: initial?.name ?? "" });
  const [errors, setErrors] = useState<{ code?: string; name?: string }>({});

  const reason = errorReason(error);
  const codeError = errors.code ?? (reason === "code_taken" ? t("errors.codeTaken") : undefined);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = orgNodeUpdateSchema.safeParse(form);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "code") next.code = t("errors.code");
        if (issue.path[0] === "name") next.name = t("errors.name");
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const result =
      target.mode === "create"
        ? await create({ type, parentId: target.parent?.id ?? null, ...form })
        : await update({ id: target.node.id, body: form });
    if ("data" in result) onClose();
  };

  const typeLabel = t(`types.${type}`);
  return (
    <Modal
      open
      onClose={onClose}
      title={target.mode === "create" ? t("createTitle", { type: typeLabel }) : t("editTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="org-node-form" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="org-node-form" onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <ErrorBanner>{error && reason !== "code_taken" ? errorMessage(error) : null}</ErrorBanner>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-lg bg-slate-50 p-3 text-sm">
          <dt className="text-slate-500">{t("type")}</dt>
          <dd>{typeLabel}</dd>
          {target.mode === "create" && target.parent && (
            <>
              <dt className="text-slate-500">{t("parent")}</dt>
              <dd>
                <span className="font-mono">{target.parent.code}</span> {target.parent.name}
              </dd>
            </>
          )}
        </dl>
        <Input
          label={t("code")}
          hint={t("codeHint")}
          value={form.code}
          onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))}
          error={codeError}
          maxLength={20}
          className="font-mono"
          required
          autoFocus
        />
        <Input
          label={t("name")}
          value={form.name}
          onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
          error={errors.name}
          maxLength={80}
          required
        />
        {target.mode === "edit" && <p className="text-sm text-slate-500">{t("moveNote")}</p>}
      </form>
    </Modal>
  );
}

export function DeleteOrgNodeModal({ node, onClose }: { node: OrgNodeDto; onClose: () => void }) {
  const t = useTranslations("orgPage");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [remove, { isLoading, error }] = useDeleteOrgNodeMutation();

  const confirm = async () => {
    const result = await remove(node.id);
    if ("data" in result) onClose();
  };

  const reason = errorReason(error);
  const message =
    reason === "has_children"
      ? t("errors.hasChildren")
      : reason === "has_assignments"
        ? t("errors.hasAssignments")
        : reason === "has_doctors"
          ? t("errors.hasDoctors")
          : reason === "has_pharmacies"
            ? t("errors.hasPharmacies")
            : errorMessage(error);
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={t("deleteTitle")}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button variant="danger" onClick={confirm} loading={isLoading}>
            {tCommon("delete")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        <ErrorBanner>{message}</ErrorBanner>
        <p className="text-slate-700">
          {t("deleteConfirm", { name: `${node.code} · ${node.name}` })}
        </p>
      </div>
    </Modal>
  );
}
