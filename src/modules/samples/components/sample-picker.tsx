"use client";

import { Minus, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { Select } from "@/components/ui/select";
import { useOnline, useSyncMeta } from "@/lib/offline/hooks";
import { useGetDoctorSamplesQuery } from "../api";

export type SampleLine = { batchId: string; qty: number };

/**
 * Samples given on a doctor visit, picked from the MPO's own stock (saved on the phone, so it works
 * offline). Quantities are capped at what is held; the doctor's monthly limit is shown and checked
 * here as a hint. The server checks both again at check-out.
 */
export function SamplePicker({
  doctorId,
  lines,
  onChange,
}: {
  doctorId: string;
  lines: SampleLine[];
  onChange: (lines: SampleLine[]) => void;
}) {
  const t = useTranslations("dcrSamples");
  const online = useOnline();
  const { data: meta } = useSyncMeta();
  const { data: history } = useGetDoctorSamplesQuery(doctorId, { skip: !online });
  const stock = meta?.sampleStock ?? [];
  const byBatch = new Map(stock.map((s) => [s.batchId, s]));
  const limit = history?.monthlyLimit ?? meta?.rules?.sampleLimit ?? null;
  const giving = lines.reduce((n, l) => n + l.qty, 0);
  const already = history?.monthTotal ?? 0;
  const left = limit === null ? null : Math.max(0, limit - already - giving);
  const addable = stock.filter((s) => !lines.some((l) => l.batchId === s.batchId));

  const setQty = (batchId: string, qty: number) =>
    onChange(lines.map((l) => (l.batchId === batchId ? { ...l, qty } : l)));

  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">{t("title")}</h3>
        {limit !== null && (
          <span className="text-xs text-slate-500">
            {history ? t("monthStatus", { given: already, limit }) : t("limitOnly", { limit })}
          </span>
        )}
      </div>
      {lines.length === 0 && (
        <p className="text-sm text-slate-500">{stock.length ? t("none") : t("noStock")}</p>
      )}
      <ul className="flex flex-col gap-2">
        {lines.map((l) => {
          const s = byBatch.get(l.batchId);
          const max = s?.qty ?? l.qty;
          const canAdd = l.qty < max && (left === null || left > 0);
          return (
            <li key={l.batchId} className="flex items-center gap-2 rounded-md bg-slate-50 p-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900">
                  {s?.productName ?? l.batchId}
                </p>
                <p className="text-xs text-slate-500">
                  {t("batchHeld", { batch: s?.batchNo ?? "", held: max })}
                </p>
              </div>
              <Button
                variant="secondary"
                size="icon"
                disabled={l.qty <= 1}
                onClick={() => setQty(l.batchId, l.qty - 1)}
                aria-label={t("less")}
              >
                <Minus className="size-4" aria-hidden />
              </Button>
              <span className="w-8 text-center text-base font-semibold" aria-live="polite">
                <Num value={l.qty} />
              </span>
              <Button
                variant="secondary"
                size="icon"
                disabled={!canAdd}
                onClick={() => setQty(l.batchId, l.qty + 1)}
                aria-label={t("more")}
              >
                <Plus className="size-4" aria-hidden />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onChange(lines.filter((x) => x.batchId !== l.batchId))}
                aria-label={t("remove")}
              >
                <X className="size-4" aria-hidden />
              </Button>
            </li>
          );
        })}
      </ul>
      {addable.length > 0 && (left === null || left > 0) && (
        <Select
          aria-label={t("add")}
          value=""
          placeholder={t("add")}
          onChange={(e) =>
            e.target.value && onChange([...lines, { batchId: e.target.value, qty: 1 }])
          }
          options={addable.map((s) => ({
            value: s.batchId,
            label: t("option", { product: s.productName, batch: s.batchNo, held: s.qty }),
          }))}
        />
      )}
      {left === 0 && giving > 0 && <p className="text-xs text-amber-800">{t("limitReached")}</p>}
    </section>
  );
}
