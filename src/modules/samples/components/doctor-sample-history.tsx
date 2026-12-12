"use client";

import { useFormatter, useTranslations } from "next-intl";
import { Num } from "@/components/ui/num";
import { useGetDoctorSamplesQuery } from "../api";

/** Samples a doctor received (all MPOs) and this month's total against the limit. Hidden on error. */
export function DoctorSampleHistory({ doctorId }: { doctorId: string }) {
  const t = useTranslations("doctorSamples");
  const format = useFormatter();
  const { data, error } = useGetDoctorSamplesQuery(doctorId);
  if (error || !data) return null;
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">{t("title")}</h2>
        <span className="text-slate-600">
          {t("monthStatus", { given: data.monthTotal, limit: data.monthlyLimit })}
        </span>
      </div>
      {data.rows.length === 0 ? (
        <p className="text-slate-500">{t("empty")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-xs text-slate-500">
              <tr>
                <th className="py-1 pr-3 font-medium">{t("date")}</th>
                <th className="py-1 pr-3 font-medium">{t("product")}</th>
                <th className="py-1 pr-3 font-medium">{t("batch")}</th>
                <th className="py-1 pr-3 text-right font-medium">{t("qty")}</th>
                <th className="py-1 font-medium">{t("mpo")}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.id} className="border-t border-slate-100">
                  <td className="py-1 pr-3 whitespace-nowrap">
                    {format.dateTime(new Date(r.at), { dateStyle: "medium" })}
                  </td>
                  <td className="py-1 pr-3">{r.product.name}</td>
                  <td className="py-1 pr-3">{r.batchNo}</td>
                  <td className="py-1 pr-3 text-right tabular-nums">
                    <Num value={r.qty} />
                  </td>
                  <td className="py-1">{r.mpo}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
