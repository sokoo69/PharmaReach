"use client";

import { useTranslations } from "next-intl";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { PLAN_FEATURE_KEYS, type PlanFeature } from "@/modules/billing/plans";
import { useSavePlanMutation } from "../api";
import { planCreateSchema, planInputSchema, type PlanAdminDto } from "../schema";
import { ErrorNote } from "./common";

const FIELDS = ["code", "name", "priceMonthly", "maxUsers", "maxMpos"] as const;
type Field = (typeof FIELDS)[number];

/** Create a plan, or edit one (the code never changes). */
export function PlanDialog({ plan, onClose }: { plan: PlanAdminDto | null; onClose: () => void }) {
  const t = useTranslations("platform.plans");
  const tFeature = useTranslations("billing.features");
  const tCommon = useTranslations("common");
  const free = plan?.code === "FREE";
  const [form, setForm] = useState<Record<Field, string>>({
    code: plan?.code ?? "",
    name: plan?.name ?? "",
    priceMonthly: plan?.priceMonthly ?? "",
    maxUsers: plan?.maxUsers?.toString() ?? "",
    maxMpos: plan?.maxMpos?.toString() ?? "",
  });
  const [features, setFeatures] = useState<PlanFeature[]>(plan?.features ?? []);
  const [isActive, setIsActive] = useState(plan?.isActive ?? true);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const [save, { isLoading, error }] = useSavePlanMutation();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = {
      name: form.name,
      priceMonthly: free ? "0" : form.priceMonthly,
      maxUsers: form.maxUsers.trim() === "" ? null : Number(form.maxUsers),
      maxMpos: form.maxMpos.trim() === "" ? null : Number(form.maxMpos),
      features,
      isActive,
    };
    const parsed = plan
      ? planInputSchema.safeParse(body)
      : planCreateSchema.safeParse({ ...body, code: form.code });
    if (!parsed.success) {
      return setInvalid(new Set(parsed.error.issues.map((i) => String(i.path[0]))));
    }
    const res = await save(plan ? { id: plan.id, body } : { ...body, code: form.code });
    if (!("error" in res)) onClose();
  };
  const field = (
    key: Field,
    extra: { hint?: string; disabled?: boolean; numeric?: boolean } = {},
  ) => (
    <Input
      label={t(`form.${key}`)}
      hint={extra.hint}
      disabled={extra.disabled}
      inputMode={extra.numeric ? "decimal" : undefined}
      value={form[key]}
      onChange={(e) => {
        setForm((f) => ({ ...f, [key]: e.target.value }));
        setInvalid(new Set());
      }}
      error={invalid.has(key) ? t(`invalid.${key}`) : undefined}
    />
  );
  return (
    <Modal
      open
      title={plan ? t("editTitle", { name: plan.name }) : t("add")}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button type="submit" form="plan" loading={isLoading}>
            {tCommon("save")}
          </Button>
        </>
      }
    >
      <form id="plan" noValidate onSubmit={submit} className="flex flex-col gap-4">
        <ErrorNote error={error} />
        {!plan && field("code", { hint: t("codeHint") })}
        {field("name")}
        {field("priceMonthly", { disabled: free, numeric: true, hint: t("priceHint") })}
        <div className="grid gap-4 sm:grid-cols-2">
          {field("maxUsers", { numeric: true, hint: t("limitHint") })}
          {field("maxMpos", { numeric: true, hint: t("limitHint") })}
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium text-slate-700">{t("features")}</legend>
          {PLAN_FEATURE_KEYS.map((f) => (
            <Checkbox
              key={f}
              label={tFeature(f)}
              checked={features.includes(f)}
              onChange={(e) =>
                setFeatures((prev) =>
                  e.target.checked ? [...prev, f] : prev.filter((x) => x !== f),
                )
              }
            />
          ))}
        </fieldset>
        <Checkbox
          label={t("form.isActive")}
          checked={isActive}
          disabled={free}
          onChange={(e) => setIsActive(e.target.checked)}
        />
        {plan && plan.companies > 0 && (
          <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
            {t("affects", { count: plan.companies })}
          </p>
        )}
      </form>
    </Modal>
  );
}
