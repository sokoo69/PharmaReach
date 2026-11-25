"use client";

import { Plus, Stethoscope, Store, X } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { dayToDate } from "@/lib/dates";
import type { PlanItem, PlanningOptions } from "../schema";

type Props = {
  day: string;
  items: PlanItem[];
  /** Name lookups only: the planning options, or the names sent with a plan under review. */
  options: Pick<PlanningOptions, "doctors" | "pharmacies">;
  editable: boolean;
  onAdd: (kind: "doctor" | "pharmacy") => void;
  onRemove: (item: PlanItem) => void;
};

/** The calls planned on the selected day. */
export function DayPanel({ day, items, options, editable, onAdd, onRemove }: Props) {
  const t = useTranslations("tourPlans");
  const format = useFormatter();
  const doctors = new Map(options.doctors.map((d) => [d.id, d]));
  const pharmacies = new Map(options.pharmacies.map((p) => [p.id, p]));

  return (
    <section className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold text-slate-900">
        {format.dateTime(dayToDate(day), {
          weekday: "long",
          day: "numeric",
          month: "long",
          timeZone: "UTC",
        })}
      </h2>
      {items.length === 0 ? (
        <p className="text-sm text-slate-500">{t("noCalls")}</p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((item) => {
            const doctor = item.doctorId ? doctors.get(item.doctorId) : undefined;
            const pharmacy = item.pharmacyId ? pharmacies.get(item.pharmacyId) : undefined;
            const Icon = item.doctorId ? Stethoscope : Store;
            const name = doctor?.name ?? pharmacy?.name ?? t("unavailable");
            return (
              <li
                key={`${item.doctorId}-${item.pharmacyId}`}
                className="flex min-h-12 items-center gap-3 py-1.5"
              >
                <Icon className="size-4 shrink-0 text-slate-400" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    {doctor && <Badge>{doctor.doctorClass}</Badge>}
                    <span className="truncate text-sm font-medium text-slate-900">{name}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {doctor?.specialty ?? pharmacy?.address}
                  </span>
                </div>
                {editable && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => onRemove(item)}
                    aria-label={t("remove", { name })}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {editable && (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="secondary" size="lg" onClick={() => onAdd("doctor")}>
            <Plus className="size-4" aria-hidden />
            {t("addDoctors")}
          </Button>
          <Button variant="secondary" size="lg" onClick={() => onAdd("pharmacy")}>
            <Plus className="size-4" aria-hidden />
            {t("addPharmacies")}
          </Button>
        </div>
      )}
    </section>
  );
}
