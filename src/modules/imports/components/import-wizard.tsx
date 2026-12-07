"use client";

import { ArrowLeft, Download, Upload } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { baseApi } from "@/store/api";
import { useAppDispatch } from "@/store/hooks";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { skipToken } from "@reduxjs/toolkit/query/react";
import {
  importsApi,
  useConfirmImportMutation,
  useGetImportQuery,
  useListImportsQuery,
  useUploadImportMutation,
} from "../api";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS, REQUIRED_COLUMNS } from "../columns";
import { FAILURE_CODES, FILE_ERROR_CODES, type ImportDto, type ImportType } from "../schema";
import { ImportErrors, ImportSummary } from "./import-result";

const RUNNING = new Set(["QUEUED", "PROCESSING"]);
const STATUS_TONE = {
  PREVIEW: "neutral",
  QUEUED: "warning",
  PROCESSING: "warning",
  DONE: "brand",
  FAILED: "danger",
} as const;

const LIST_HREF = { DOCTOR: "/doctors", PHARMACY: "/pharmacies", SALES: "/targets" } as const;
const LIST_TAGS = {
  DOCTOR: ["Doctor"],
  PHARMACY: ["Pharmacy"],
  SALES: ["Sales", "Target"],
} as const;

export function ImportWizard({ type }: { type: ImportType }) {
  const t = useTranslations("imports");
  const format = useFormatter();
  const dispatch = useAppDispatch();
  const errorMessage = useApiErrorMessage();
  const listHref = LIST_HREF[type];
  const [file, setFile] = useState<File | null>(null);
  const [importId, setImportId] = useState<string | null>(null);
  const [upload, uploadState] = useUploadImportMutation();
  const [confirm, confirmState] = useConfirmImportMutation();
  const { data: history = [] } = useListImportsQuery(type);
  // Poll while the job runs: read the cached status (no subscription), then subscribe with it.
  const cached = importsApi.endpoints.getImport.useQueryState(importId ?? skipToken);
  const running = !!cached.data && RUNNING.has(cached.data.status);
  const { data: job } = useGetImportQuery(importId ?? skipToken, {
    pollingInterval: running ? 1500 : 0,
  });
  // Lists elsewhere refresh once rows were created.
  useEffect(() => {
    if (job?.status === "DONE") {
      dispatch(baseApi.util.invalidateTags([...LIST_TAGS[type], "Import"]));
    }
  }, [job?.status, type, dispatch]);

  /** File-level upload rejections have their own messages. */
  const uploadError = (() => {
    const err = uploadState.error;
    if (!err) return null;
    const details = isApiQueryError(err)
      ? (err.data as { details?: { reason?: string; columns?: string[] } }).details
      : undefined;
    const reason = FILE_ERROR_CODES.find((c) => c === details?.reason);
    return reason
      ? t(`fileErrors.${reason}`, {
          columns: details?.columns?.join(", ") ?? "",
          maxRows: MAX_IMPORT_ROWS,
        })
      : errorMessage(err);
  })();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;
    const result = await upload({ type, file });
    if ("data" in result && result.data) setImportId(result.data.id);
  };
  const reset = () => {
    setImportId(null);
    setFile(null);
    uploadState.reset();
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Link
        href={listHref}
        className="inline-flex items-center gap-1 self-start text-sm text-slate-600 hover:underline"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <PageHeader title={t(`${type}.title`)} subtitle={t(`${type}.subtitle`)} />

      {!job ? (
        <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 text-sm">
          <h2 className="text-base font-semibold text-slate-900">{t("step1")}</h2>
          <p className="text-slate-600">{t("templateHint")}</p>
          <a
            href={`/api/v1/imports/template?type=${type}`}
            className={buttonClasses({ variant: "secondary", className: "self-start" })}
            download
          >
            <Download className="size-4" aria-hidden />
            {t("downloadTemplate")}
          </a>
          <ul className="list-disc space-y-1 pl-5 text-slate-600">
            <li>{t("rules.required", { columns: REQUIRED_COLUMNS[type].join(", ") })}</li>
            <li>{t("rules.columns", { columns: IMPORT_COLUMNS[type].join(", ") })}</li>
            <li>{t(`${type}.rules`)}</li>
            <li>{t("rules.limits", { maxRows: MAX_IMPORT_ROWS })}</li>
            <li>{t(`${type}.duplicates`)}</li>
          </ul>
          <form onSubmit={submit} className="flex flex-col gap-3 border-t border-slate-200 pt-4">
            <h2 className="text-base font-semibold text-slate-900">{t("step2")}</h2>
            {uploadError && (
              <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
                {uploadError}
              </p>
            )}
            <label className="flex flex-col gap-1.5">
              <span className="font-medium text-slate-700">{t("file")}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                className="file:bg-brand-50 file:text-brand-700 text-slate-700 file:mr-3 file:rounded-md file:border-0 file:px-3 file:py-2 file:font-medium"
              />
            </label>
            <Button
              type="submit"
              size="lg"
              className="self-start"
              disabled={!file}
              loading={uploadState.isLoading}
            >
              <Upload className="size-4" aria-hidden />
              {t("uploadAndCheck")}
            </Button>
          </form>
        </section>
      ) : (
        <JobPanel
          job={job}
          confirming={confirmState.isLoading}
          confirmError={confirmState.error ? errorMessage(confirmState.error) : null}
          onConfirm={() => void confirm(job.id)}
          onReset={reset}
          listHref={listHref}
        />
      )}

      {history.length > 0 && (
        <section className="flex flex-col gap-2 text-sm">
          <h2 className="text-base font-semibold text-slate-900">{t("history")}</h2>
          <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
            {history.map((h) => (
              <li key={h.id}>
                <button
                  type="button"
                  onClick={() => setImportId(h.id)}
                  className="flex min-h-12 w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-left hover:bg-slate-50"
                >
                  <span className="font-medium text-slate-900">{h.fileName}</span>
                  <Badge tone={STATUS_TONE[h.status]}>{t(`status.${h.status}`)}</Badge>
                  <span className="text-slate-500">
                    {format.dateTime(new Date(h.createdAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                  </span>
                  {h.status === "DONE" && (
                    <span className="ml-auto text-slate-600">
                      {t("historyCounts", { created: h.createdCount, failed: h.failedCount })}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function JobPanel(props: {
  job: ImportDto;
  confirming: boolean;
  confirmError: string | null;
  onConfirm: () => void;
  onReset: () => void;
  listHref: string;
}) {
  const { job } = props;
  const t = useTranslations("imports");
  const progress = job.validRows ? Math.round((job.processedRows / job.validRows) * 100) : 0;
  const failure = FAILURE_CODES.find((c) => c === job.failureCode);

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-semibold text-slate-900">{job.fileName}</h2>
        <Badge tone={STATUS_TONE[job.status]}>{t(`status.${job.status}`)}</Badge>
      </div>
      <ImportSummary job={job} />

      {(job.status === "QUEUED" || job.status === "PROCESSING") && (
        <div className="flex flex-col gap-2" role="status">
          <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
            <div className="bg-brand-600 h-full transition-all" style={{ width: `${progress}%` }} />
          </div>
          <p className="text-slate-600">
            {job.status === "QUEUED"
              ? t("queued")
              : t("processing", { done: job.processedRows, total: job.validRows })}
          </p>
        </div>
      )}
      {job.status === "DONE" && (
        <p className="text-brand-700 font-medium">{t("done", { created: job.createdCount })}</p>
      )}
      {job.status === "FAILED" && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {t(`failures.${failure ?? "internal"}`)}
        </p>
      )}
      {props.confirmError && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
          {props.confirmError}
        </p>
      )}

      <ImportErrors job={job} />

      <div className="flex flex-wrap gap-2 border-t border-slate-200 pt-4">
        {job.status === "PREVIEW" && (
          <Button
            size="lg"
            onClick={props.onConfirm}
            loading={props.confirming}
            disabled={job.validRows === 0}
          >
            {t("importValid", { count: job.validRows })}
          </Button>
        )}
        {job.status === "DONE" && (
          <Link href={props.listHref} className={buttonClasses({ size: "lg" })}>
            {t(`${job.type}.viewList`)}
          </Link>
        )}
        {!RUNNING.has(job.status) && (
          <Button size="lg" variant="secondary" onClick={props.onReset}>
            {job.status === "PREVIEW" ? t("chooseAnother") : t("importAnother")}
          </Button>
        )}
      </div>
    </section>
  );
}
