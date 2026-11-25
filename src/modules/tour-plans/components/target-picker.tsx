"use client";

import { Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { weekdayOf } from "../rules";
import type { PlanningOptions } from "../schema";

type Props = {
  kind: "doctor" | "pharmacy";
  day: string;
  options: PlanningOptions;
  /** Ids already planned on `day`. */
  selected: ReadonlySet<string>;
  /** Days each doctor is planned this month (for "2 of 4"). */
  plannedCount: ReadonlyMap<string, number>;
  onToggle: (id: string, on: boolean) => void;
  onClose: () => void;
};

const CLASS_TONE = { A: "brand", B: "warning", C: "neutral" } as const;

/** Multi-select of doctors or pharmacies for one day. Changes apply immediately. */
export function TargetPicker(props: Props) {
  const { kind, day, options, selected, plannedCount, onToggle, onClose } = props;
  const t = useTranslations("tourPlans");
  const [q, setQ] = useState("");
  const weekday = weekdayOf(day);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    const match = (...fields: string[]) =>
      !term || fields.some((f) => f.toLowerCase().includes(term));
    if (kind === "pharmacy") {
      return options.pharmacies
        .filter((p) => match(p.name, p.address, p.territoryCode))
        .map((p) => ({ id: p.id, title: p.name, sub: p.address || p.territoryCode, extra: null }));
    }
    // Doctors who sit in a chamber on this weekday first, then class, then name.
    return options.doctors
      .filter((d) => match(d.name, d.specialty, d.territoryCode))
      .map((d) => ({ d, sits: d.days.includes(weekday) }))
      .sort(
        (a, b) =>
          Number(b.sits) - Number(a.sits) ||
          a.d.doctorClass.localeCompare(b.d.doctorClass) ||
          a.d.name.localeCompare(b.d.name),
      )
      .map(({ d, sits }) => ({
        id: d.id,
        title: d.name,
        sub: `${d.specialty} · ${t("plannedOf", {
          planned: plannedCount.get(d.id) ?? 0,
          required: options.visitsPerMonth[d.doctorClass],
        })}`,
        extra: { doctorClass: d.doctorClass, sits, knownHours: d.days.length > 0 },
      }));
  }, [kind, options, q, weekday, plannedCount, t]);

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title={t(kind === "doctor" ? "pickDoctors" : "pickPharmacies", { count: selected.size })}
      footer={<Button onClick={onClose}>{t("done")}</Button>}
    >
      <div className="flex flex-col gap-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
            aria-hidden
          />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-9"
            autoFocus
          />
        </div>
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">{t("noTargets")}</p>
        ) : (
          <ul className="flex max-h-[60vh] flex-col divide-y divide-slate-100 overflow-y-auto">
            {rows.map((r) => (
              <li key={r.id} className="py-2.5">
                <Checkbox
                  checked={selected.has(r.id)}
                  onChange={(e) => onToggle(r.id, e.target.checked)}
                  label={
                    <span className="flex flex-wrap items-center gap-2">
                      {r.extra && (
                        <Badge tone={CLASS_TONE[r.extra.doctorClass]}>{r.extra.doctorClass}</Badge>
                      )}
                      <span className="font-medium">{r.title}</span>
                      {r.extra?.knownHours && !r.extra.sits && (
                        <span className="text-xs text-amber-700">{t("notInChamber")}</span>
                      )}
                    </span>
                  }
                  hint={r.sub}
                />
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}
