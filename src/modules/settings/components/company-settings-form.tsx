"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useApiErrorMessage } from "@/store/use-api-error";
import { WEEKDAYS, type Weekday } from "@/modules/doctors/schema";
import { useGetCompanySettingsQuery, useUpdateCompanySettingsMutation } from "../api";
import {
  DOCTOR_CLASSES,
  SETTINGS_LIMITS as L,
  companySettingsSchema,
  type CompanySettings,
} from "../schema";

/** Number fields are edited as text so a cleared field does not snap to 0. */
type FormState = {
  gpsRadiusM: string;
  gpsAccuracyM: string;
  photoProofRequired: boolean;
  visitsPerMonth: Record<(typeof DOCTOR_CLASSES)[number], string>;
  sampleLimitPerDoctorPerMonth: string;
  sampleAlertDoctorPct: string;
  sampleAlertMismatchUnits: string;
  lowStockUnits: string;
  nearExpiryDays: string;
  lateAfter: string;
  weeklyOff: Weekday[];
  daHeadquarter: string;
  daOutstation: string;
  outstationKm: string;
  taPerKm: string;
  maxKmPerDay: string;
};
type ErrorKey =
  | "gpsRadiusM"
  | "gpsAccuracyM"
  | "visitsPerMonth"
  | "sampleLimitPerDoctorPerMonth"
  | "sampleAlertDoctorPct"
  | "sampleAlertMismatchUnits"
  | "lowStockUnits"
  | "nearExpiryDays"
  | "lateAfter"
  | "weeklyOff"
  | "daHeadquarter"
  | "daOutstation"
  | "outstationKm"
  | "taPerKm"
  | "maxKmPerDay";

const toForm = (s: CompanySettings): FormState => ({
  gpsRadiusM: String(s.gpsRadiusM),
  gpsAccuracyM: String(s.gpsAccuracyM),
  photoProofRequired: s.photoProofRequired,
  visitsPerMonth: {
    A: String(s.visitsPerMonth.A),
    B: String(s.visitsPerMonth.B),
    C: String(s.visitsPerMonth.C),
  },
  sampleLimitPerDoctorPerMonth: String(s.sampleLimitPerDoctorPerMonth),
  sampleAlertDoctorPct: String(s.sampleAlertDoctorPct),
  sampleAlertMismatchUnits: String(s.sampleAlertMismatchUnits),
  lowStockUnits: String(s.lowStockUnits),
  nearExpiryDays: String(s.nearExpiryDays),
  lateAfter: s.lateAfter,
  weeklyOff: s.weeklyOff,
  daHeadquarter: s.daHeadquarter,
  daOutstation: s.daOutstation,
  outstationKm: String(s.outstationKm),
  taPerKm: s.taPerKm,
  maxKmPerDay: String(s.maxKmPerDay),
});

/** "" → NaN, so an empty field fails validation instead of becoming 0. */
const num = (v: string) => (v.trim() === "" ? Number.NaN : Number(v));

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 sm:p-6">
      <div>
        <h2 className="text-base font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** Loads the settings, then renders the form seeded with them. */
export function CompanySettingsForm() {
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const { data, error } = useGetCompanySettingsQuery();

  if (error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">{tCommon("loading")}</p>;
  return <SettingsFields initial={data} />;
}

function SettingsFields({ initial }: { initial: CompanySettings }) {
  const t = useTranslations("companySettings");
  const tDays = useTranslations("doctorsPage.weekdays");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [save, { isLoading: saving, error: saveError }] = useUpdateCompanySettingsMutation();
  const [form, setForm] = useState<FormState>(() => toForm(initial));
  const [errors, setErrors] = useState<Partial<Record<ErrorKey, boolean>>>({});
  const [saved, setSaved] = useState(false);

  const update = (patch: Partial<FormState>) => {
    setSaved(false);
    setForm((f) => ({ ...f, ...patch }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const parsed = companySettingsSchema.safeParse({
      gpsRadiusM: num(form.gpsRadiusM),
      gpsAccuracyM: num(form.gpsAccuracyM),
      photoProofRequired: form.photoProofRequired,
      visitsPerMonth: {
        A: num(form.visitsPerMonth.A),
        B: num(form.visitsPerMonth.B),
        C: num(form.visitsPerMonth.C),
      },
      sampleLimitPerDoctorPerMonth: num(form.sampleLimitPerDoctorPerMonth),
      sampleAlertDoctorPct: num(form.sampleAlertDoctorPct),
      sampleAlertMismatchUnits: num(form.sampleAlertMismatchUnits),
      lowStockUnits: num(form.lowStockUnits),
      nearExpiryDays: num(form.nearExpiryDays),
      lateAfter: form.lateAfter,
      weeklyOff: form.weeklyOff,
      daHeadquarter: form.daHeadquarter,
      daOutstation: form.daOutstation,
      outstationKm: num(form.outstationKm),
      taPerKm: form.taPerKm,
      maxKmPerDay: num(form.maxKmPerDay),
    });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], true])));
      return;
    }
    setErrors({});
    const result = await save(parsed.data);
    if ("data" in result) setSaved(true);
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
      {saveError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(saveError)}
        </p>
      )}
      <Section title={t("visitTitle")} description={t("visitDescription")}>
        <div className="max-w-xs">
          <Input
            type="number"
            inputMode="numeric"
            label={t("gpsRadius")}
            hint={t("gpsRadiusHint", L.gpsRadiusM)}
            min={L.gpsRadiusM.min}
            max={L.gpsRadiusM.max}
            value={form.gpsRadiusM}
            onChange={(e) => update({ gpsRadiusM: e.target.value })}
            error={errors.gpsRadiusM ? t("errors.range", L.gpsRadiusM) : undefined}
          />
        </div>
        <div className="max-w-xs">
          <Input
            type="number"
            inputMode="numeric"
            label={t("gpsAccuracy")}
            hint={t("gpsAccuracyHint", L.gpsAccuracyM)}
            min={L.gpsAccuracyM.min}
            max={L.gpsAccuracyM.max}
            value={form.gpsAccuracyM}
            onChange={(e) => update({ gpsAccuracyM: e.target.value })}
            error={errors.gpsAccuracyM ? t("errors.range", L.gpsAccuracyM) : undefined}
          />
        </div>
        <Checkbox
          label={t("photoProof")}
          hint={t("photoProofHint")}
          checked={form.photoProofRequired}
          onChange={(e) => update({ photoProofRequired: e.target.checked })}
        />
      </Section>
      <Section title={t("frequencyTitle")} description={t("frequencyDescription")}>
        <div className="grid max-w-md grid-cols-3 gap-4">
          {DOCTOR_CLASSES.map((c) => (
            <Input
              key={c}
              type="number"
              inputMode="numeric"
              label={t("classLabel", { class: c })}
              min={L.visitsPerMonth.min}
              max={L.visitsPerMonth.max}
              value={form.visitsPerMonth[c]}
              onChange={(e) =>
                update({ visitsPerMonth: { ...form.visitsPerMonth, [c]: e.target.value } })
              }
            />
          ))}
        </div>
        {errors.visitsPerMonth && (
          <p role="alert" className="text-sm text-red-600">
            {t("errors.range", L.visitsPerMonth)}
          </p>
        )}
      </Section>
      <Section title={t("samplesTitle")} description={t("samplesDescription")}>
        <div className="max-w-xs">
          <Input
            type="number"
            inputMode="numeric"
            label={t("sampleLimit")}
            hint={t("sampleLimitHint")}
            min={L.sampleLimit.min}
            max={L.sampleLimit.max}
            value={form.sampleLimitPerDoctorPerMonth}
            onChange={(e) => update({ sampleLimitPerDoctorPerMonth: e.target.value })}
            error={
              errors.sampleLimitPerDoctorPerMonth ? t("errors.range", L.sampleLimit) : undefined
            }
          />
        </div>
        <div className="max-w-xs">
          <Input
            type="number"
            inputMode="numeric"
            label={t("sampleAlertDoctorPct")}
            hint={t("sampleAlertDoctorPctHint")}
            min={L.sampleAlertDoctorPct.min}
            max={L.sampleAlertDoctorPct.max}
            value={form.sampleAlertDoctorPct}
            onChange={(e) => update({ sampleAlertDoctorPct: e.target.value })}
            error={
              errors.sampleAlertDoctorPct ? t("errors.range", L.sampleAlertDoctorPct) : undefined
            }
          />
        </div>
        <div className="max-w-xs">
          <Input
            type="number"
            inputMode="numeric"
            label={t("sampleAlertMismatchUnits")}
            hint={t("sampleAlertMismatchUnitsHint")}
            min={L.sampleAlertMismatchUnits.min}
            max={L.sampleAlertMismatchUnits.max}
            value={form.sampleAlertMismatchUnits}
            onChange={(e) => update({ sampleAlertMismatchUnits: e.target.value })}
            error={
              errors.sampleAlertMismatchUnits
                ? t("errors.range", L.sampleAlertMismatchUnits)
                : undefined
            }
          />
        </div>
      </Section>
      <Section title={t("stockTitle")} description={t("stockDescription")}>
        <div className="grid max-w-md gap-4 sm:grid-cols-2">
          {(["lowStockUnits", "nearExpiryDays"] as const).map((k) => (
            <Input
              key={k}
              type="number"
              inputMode="numeric"
              label={t(k)}
              hint={t(`${k}Hint`)}
              min={L[k].min}
              max={L[k].max}
              value={form[k]}
              onChange={(e) => update({ [k]: e.target.value })}
              error={errors[k] ? t("errors.range", L[k]) : undefined}
            />
          ))}
        </div>
      </Section>
      <Section title={t("attendanceTitle")} description={t("attendanceDescription")}>
        <div className="max-w-xs">
          <Input
            type="time"
            label={t("lateAfter")}
            hint={t("lateAfterHint")}
            value={form.lateAfter}
            onChange={(e) => update({ lateAfter: e.target.value })}
            error={errors.lateAfter ? t("errors.time") : undefined}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium text-slate-900">{t("weeklyOff")}</legend>
          <div className="flex flex-wrap gap-4">
            {WEEKDAYS.map((d) => (
              <Checkbox
                key={d}
                label={tDays(d)}
                checked={form.weeklyOff.includes(d)}
                onChange={(e) =>
                  update({
                    weeklyOff: e.target.checked
                      ? [...form.weeklyOff, d]
                      : form.weeklyOff.filter((w) => w !== d),
                  })
                }
              />
            ))}
          </div>
          {errors.weeklyOff && <p className="text-sm text-red-700">{t("errors.weeklyOff")}</p>}
        </fieldset>
      </Section>
      <Section title={t("expenseTitle")} description={t("expenseDescription")}>
        <div className="grid max-w-xl gap-4 sm:grid-cols-3">
          {(["daHeadquarter", "daOutstation", "taPerKm"] as const).map((k) => (
            <Input
              key={k}
              inputMode="decimal"
              label={t(k)}
              value={form[k]}
              onChange={(e) => update({ [k]: e.target.value })}
              error={errors[k] ? t("errors.amount") : undefined}
            />
          ))}
        </div>
        <div className="grid max-w-md gap-4 sm:grid-cols-2">
          {(["outstationKm", "maxKmPerDay"] as const).map((k) => (
            <Input
              key={k}
              type="number"
              inputMode="numeric"
              label={t(k)}
              hint={t(`${k}Hint`)}
              min={L[k].min}
              max={L[k].max}
              value={form[k]}
              onChange={(e) => update({ [k]: e.target.value })}
              error={errors[k] ? t("errors.range", L[k]) : undefined}
            />
          ))}
        </div>
      </Section>
      <div className="flex items-center gap-3">
        <Button type="submit" loading={saving}>
          {tCommon("save")}
        </Button>
        {saved && (
          <span role="status" className="text-brand-700 inline-flex items-center gap-1 text-sm">
            <Check className="size-4" aria-hidden />
            {t("saved")}
          </span>
        )}
      </div>
    </form>
  );
}
