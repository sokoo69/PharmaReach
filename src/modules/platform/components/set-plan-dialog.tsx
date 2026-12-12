"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { dhakaDate } from "@/lib/dates";
import { useListPlansQuery, useSetTenantPlanMutation } from "../api";
import { tenantPlanSchema } from "../schema";
import { ErrorNote } from "./common";

/** Give a company a plan by hand, with or without a last day. */
export function SetPlanDialog({
  tenant,
  onClose,
}: {
  tenant: { id: string; name: string };
  onClose: () => void;
}) {
  const t = useTranslations("platform.tenant");
  const tCommon = useTranslations("common");
  const { data: plans } = useListPlansQuery();
  const [planId, setPlanId] = useState("");
  const [until, setUntil] = useState("");
  const [note, setNote] = useState("");
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [save, { isLoading, error }] = useSetTenantPlanMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { planId, until: until || null, note: note.trim() };
    const parsed = tenantPlanSchema.safeParse(body);
    if (!parsed.success) {
      return setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
    }
    const res = await save({ id: tenant.id, body });
    if (!("error" in res)) onClose();
  };
  return (
    <Modal
      open
      title={t("changePlanTitle", { name: tenant.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="set-plan" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="set-plan" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <p className="text-sm text-slate-700">{t("changePlanHelp")}</p>
        <ErrorNote error={error} />
        <Select
          label={t("plan")}
          value={planId}
          placeholder={t("pickPlan")}
          onChange={(e) => {
            setPlanId(e.target.value);
            setInvalid(new Set());
          }}
          options={(plans ?? [])
            .filter((p) => p.isActive)
            .map((p) => ({ value: p.id, label: p.name }))}
          error={invalid.has("planId") ? t("planInvalid") : undefined}
        />
        <Input
          type="date"
          label={t("lastDay")}
          hint={t("lastDayHint")}
          min={dhakaDate(new Date())}
          value={until}
          onChange={(e) => setUntil(e.target.value)}
        />
        <Input
          label={t("note")}
          maxLength={300}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setInvalid(new Set());
          }}
          error={invalid.has("note") ? t("reasonInvalid") : undefined}
        />
      </form>
    </Modal>
  );
}
