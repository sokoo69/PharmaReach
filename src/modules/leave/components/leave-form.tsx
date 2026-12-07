"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { dhakaDate } from "@/lib/dates";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useCreateLeaveMutation } from "../api";
import { LEAVE_TYPES, leaveInputSchema, type LeaveType } from "../schema";

const REASONS = ["end_before_start", "too_long", "too_old", "no_working_days", "overlap"] as const;

export function LeaveForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations("leave");
  const generic = useApiErrorMessage();
  const today = dhakaDate(new Date());
  const [form, setForm] = useState({
    type: "CASUAL" as LeaveType,
    startDate: today,
    endDate: today,
    reason: "",
  });
  const [shown, setShown] = useState(false);
  const [create, state] = useCreateLeaveMutation();
  const parsed = leaveInputSchema.safeParse(form);
  const bad = new Set(parsed.success ? [] : parsed.error.issues.map((i) => String(i.path[0])));
  const known = REASONS.find((r) => r === apiErrorReason(state.error));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function submit() {
    setShown(true);
    if (!parsed.success) return;
    const ok = await create(form)
      .unwrap()
      .then(
        () => true,
        () => false,
      );
    if (ok) onDone();
  }
  return (
    <div className="flex flex-col gap-3 text-sm">
      {state.error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {known ? t(`errors.${known}`) : generic(state.error)}
        </p>
      ) : null}
      <Select
        label={t("type")}
        value={form.type}
        onChange={(e) => set({ type: e.target.value as LeaveType })}
        options={LEAVE_TYPES.map((v) => ({ value: v, label: t(`types.${v}`) }))}
      />
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="date"
          label={t("from")}
          value={form.startDate}
          onChange={(e) =>
            set({
              startDate: e.target.value,
              endDate: form.endDate < e.target.value ? e.target.value : form.endDate,
            })
          }
        />
        <Input
          type="date"
          label={t("to")}
          value={form.endDate}
          min={form.startDate}
          onChange={(e) => set({ endDate: e.target.value })}
        />
      </div>
      <Input
        label={t("reason")}
        value={form.reason}
        maxLength={300}
        onChange={(e) => set({ reason: e.target.value })}
        error={shown && bad.has("reason") ? t("reasonRequired") : undefined}
      />
      <p className="text-xs text-slate-500">{t("formHint")}</p>
      <div className="flex justify-end">
        <Button loading={state.isLoading} onClick={() => void submit()}>
          {t("submit")}
        </Button>
      </div>
    </div>
  );
}
