"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { startImpersonationAction } from "@/modules/impersonation/actions";
import { IMPERSONATION_MINUTES } from "@/modules/impersonation/claims";
import { impersonationReason } from "@/modules/impersonation/schema";

/** Asks for the reason, records it, then opens the company's screens read-only. */
export function SupportViewDialog({
  tenant,
  onClose,
}: {
  tenant: { id: string; name: string };
  onClose: () => void;
}) {
  const t = useTranslations("impersonation");
  const tCommon = useTranslations("common");
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<"reason" | "failed" | null>(null);
  const [pending, start] = useTransition();

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!impersonationReason.safeParse(reason).success) return setProblem("reason");
    start(async () => {
      const { ok } = await startImpersonationAction({ tenantId: tenant.id, reason });
      // A full load, so nothing cached for the platform panel is mixed with the company's data.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
      if (ok) window.location.assign("/dashboard");
      else setProblem("failed");
    });
  };
  return (
    <Modal
      open
      title={t("title", { name: tenant.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="support-view" loading={pending}>
            {t("start")}
          </Button>
        </>
      }
    >
      <form id="support-view" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-700">{t("help", { minutes: IMPERSONATION_MINUTES })}</p>
        {problem === "failed" && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {t("failed")}
          </p>
        )}
        <Input
          label={t("reason")}
          hint={t("reasonHint")}
          maxLength={300}
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setProblem(null);
          }}
          error={problem === "reason" ? t("reasonInvalid") : undefined}
        />
      </form>
    </Modal>
  );
}
