"use client";

import { Download } from "lucide-react";
import { useTranslations } from "next-intl";
import { buttonClasses } from "@/components/ui/button";
import { Num } from "@/components/ui/num";
import { ROW_ERROR_CODES, type ImportDto, type RowErrorCode } from "../schema";

/** Summary numbers and the error table, shared by the preview and the finished result. */
export function ImportSummary({ job }: { job: ImportDto }) {
  const t = useTranslations("imports");
  const finished = job.status === "DONE" || job.status === "FAILED";
  const stats = finished
    ? [
        { label: t("stats.created"), value: job.createdCount, tone: "text-brand-700" },
        { label: t("stats.failed"), value: job.failedCount, tone: "text-red-700" },
        { label: t("stats.skipped"), value: job.totalRows - job.validRows, tone: "text-amber-700" },
      ]
    : [
        { label: t("stats.total"), value: job.totalRows, tone: "text-slate-900" },
        { label: t("stats.valid"), value: job.validRows, tone: "text-brand-700" },
        { label: t("stats.invalid"), value: job.totalRows - job.validRows, tone: "text-red-700" },
      ];
  return (
    <dl className="grid grid-cols-3 gap-2 text-center">
      {stats.map((s) => (
        <div key={s.label} className="rounded-md bg-slate-50 px-2 py-3">
          <dd className={`text-2xl font-semibold ${s.tone}`}>
            <Num value={s.value} />
          </dd>
          <dt className="text-xs text-slate-600">{s.label}</dt>
        </div>
      ))}
    </dl>
  );
}

export function ImportErrors({ job }: { job: ImportDto }) {
  const t = useTranslations("imports");
  if (job.errorRowCount === 0) return null;
  const message = (code: RowErrorCode) =>
    ROW_ERROR_CODES.includes(code) ? t(`codes.${code}`) : code;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900">
          {t("errorsTitle", { count: job.errorRowCount })}
        </h3>
        <a
          href={`/api/v1/imports/${job.id}/errors`}
          className={buttonClasses({ variant: "secondary", size: "sm" })}
          download
        >
          <Download className="size-4" aria-hidden />
          {t("downloadErrors")}
        </a>
      </div>
      <div className="max-h-96 overflow-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t("errorsTitle", { count: job.errorRowCount })}</caption>
          <thead className="sticky top-0 bg-slate-50 text-xs text-slate-600 uppercase">
            <tr>
              <th scope="col" className="px-3 py-2">
                {t("colRow")}
              </th>
              <th scope="col" className="px-3 py-2">
                {t("colName")}
              </th>
              <th scope="col" className="px-3 py-2">
                {t("colProblems")}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {job.errorRows.map((r) => (
              <tr key={r.row} className="align-top">
                <td className="px-3 py-2 font-mono text-slate-600">
                  <Num value={r.row} />
                </td>
                <td className="px-3 py-2 text-slate-900">
                  {r.values.name || r.values.invoice_no || "—"}
                </td>
                <td className="px-3 py-2">
                  <ul className="flex flex-col gap-0.5">
                    {r.errors.map((e) => (
                      <li key={`${e.column}-${e.code}`}>
                        <span className="font-mono text-xs text-slate-500">{e.column}</span>{" "}
                        <span className="text-red-700">{message(e.code)}</span>
                      </li>
                    ))}
                  </ul>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {job.errorRowCount > job.errorRows.length && (
        <p className="text-sm text-slate-500">
          {t("moreErrors", { shown: job.errorRows.length, total: job.errorRowCount })}
        </p>
      )}
    </section>
  );
}
