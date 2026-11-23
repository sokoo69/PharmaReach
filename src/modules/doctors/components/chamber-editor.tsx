"use client";

import { Plus, Trash2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { LocationField } from "@/components/map/location-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { LatLng } from "@/lib/geo";
import { MAX_SLOTS, WEEKDAYS, type Weekday } from "../schema";

export type SlotForm = { days: Weekday[]; from: string; to: string };
export type ChamberForm = {
  id?: string;
  /** Stable React key for chambers not saved yet. */
  key: string;
  name: string;
  address: string;
  pin: LatLng | null;
  hours: SlotForm[];
};
export type ChamberErrors = { name?: string; pin?: string; hours?: string };

type Props = {
  index: number;
  chamber: ChamberForm;
  errors?: ChamberErrors;
  readOnly: boolean;
  canRemove: boolean;
  onChange: (next: ChamberForm) => void;
  onRemove: () => void;
};

export function ChamberEditor({
  index,
  chamber,
  errors,
  readOnly,
  canRemove,
  onChange,
  onRemove,
}: Props) {
  const t = useTranslations("doctorsPage");
  const set = (patch: Partial<ChamberForm>) => onChange({ ...chamber, ...patch });

  const setSlot = (i: number, patch: Partial<SlotForm>) =>
    set({ hours: chamber.hours.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const toggleDay = (i: number, day: Weekday) => {
    const days = chamber.hours[i].days;
    setSlot(i, { days: days.includes(day) ? days.filter((d) => d !== day) : [...days, day] });
  };

  return (
    <fieldset
      className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4"
      disabled={readOnly}
    >
      <legend className="sr-only">{t("chamberN", { n: index + 1 })}</legend>
      <div className="flex items-center justify-between gap-2">
        <h3 aria-hidden className="text-sm font-semibold text-slate-900">
          {t("chamberN", { n: index + 1 })}
        </h3>
        {!readOnly && canRemove && (
          <Button variant="ghost" size="sm" onClick={onRemove}>
            <Trash2 className="size-4" aria-hidden />
            {t("removeChamber")}
          </Button>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label={t("chamberName")}
          placeholder={t("chamberNamePlaceholder")}
          value={chamber.name}
          onChange={(e) => set({ name: e.target.value })}
          error={errors?.name}
          maxLength={120}
          required
        />
        <Input
          label={t("address")}
          value={chamber.address}
          onChange={(e) => set({ address: e.target.value })}
          maxLength={300}
        />
      </div>
      <LocationField
        value={chamber.pin}
        onChange={(pin) => set({ pin })}
        readOnly={readOnly}
        error={errors?.pin}
      />
      <div className="flex flex-col gap-3">
        <span className="text-sm font-medium text-slate-700">{t("visitingHours")}</span>
        {chamber.hours.length === 0 && <p className="text-sm text-slate-500">{t("noHours")}</p>}
        {chamber.hours.map((slot, i) => (
          <div key={i} className="flex flex-col gap-3 rounded-md bg-slate-50 p-3">
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t("days")}>
              {WEEKDAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={slot.days.includes(d)}
                  onClick={() => toggleDay(i, d)}
                  className={cn(
                    "h-9 min-w-11 rounded-md border px-2 text-sm font-medium",
                    slot.days.includes(d)
                      ? "border-brand-600 bg-brand-600 text-white"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100",
                  )}
                >
                  {t(`weekdays.${d}`)}
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-32">
                <Input
                  type="time"
                  label={t("from")}
                  value={slot.from}
                  onChange={(e) => setSlot(i, { from: e.target.value })}
                />
              </div>
              <div className="w-32">
                <Input
                  type="time"
                  label={t("to")}
                  value={slot.to}
                  onChange={(e) => setSlot(i, { to: e.target.value })}
                />
              </div>
              {!readOnly && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => set({ hours: chamber.hours.filter((_, j) => j !== i) })}
                  aria-label={t("removeSlot")}
                >
                  <X className="size-4" aria-hidden />
                </Button>
              )}
            </div>
          </div>
        ))}
        {errors?.hours && <p className="text-sm text-red-600">{errors.hours}</p>}
        {!readOnly && chamber.hours.length < MAX_SLOTS && (
          <Button
            variant="secondary"
            size="sm"
            className="self-start"
            onClick={() =>
              set({ hours: [...chamber.hours, { days: [], from: "17:00", to: "21:00" }] })
            }
          >
            <Plus className="size-4" aria-hidden />
            {t("addSlot")}
          </Button>
        )}
      </div>
    </fieldset>
  );
}
