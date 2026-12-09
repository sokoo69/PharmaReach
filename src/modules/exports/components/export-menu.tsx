"use client";

import { Download, FileSpreadsheet, FileText, Loader2, Sheet } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { buttonClasses } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { exportsApi, useGetExportJobQuery } from "../api";
import { EXPORT_FORMATS, type ExportFormatKey, type ExportJobDto } from "../schema";

const ICONS = { CSV: Sheet, XLSX: FileSpreadsheet, PDF: FileText } as const;

type Params = Record<string, string | number | boolean | null | undefined>;

function query(params: Params, format: ExportFormatKey) {
  const q = new URLSearchParams({ format });
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== null && v !== "" && k !== "page" && k !== "pageSize")
      q.set(k, String(v));
  return q.toString();
}

function saveBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const fileNameFrom = (res: Response, fallback: string) =>
  /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallback;

/**
 * Export button for any list or report: CSV, Excel or PDF of what is on screen (same filters).
 * Small exports download at once; large ones are prepared in the background and offered as a
 * download link when ready.
 */
export function ExportMenu({
  exportKey,
  params,
  disabled,
}: {
  exportKey: string;
  params: Params;
  disabled?: boolean;
}) {
  const t = useTranslations("exports");
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<ExportFormatKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (
        e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const run = async (format: ExportFormatKey) => {
    setOpen(false);
    setBusy(format);
    setError(null);
    try {
      const res = await fetch(`/api/v1/exports/${exportKey}?${query(params, format)}`, {
        credentials: "same-origin",
      });
      if (res.status === 202) {
        const body = (await res.json()) as { data: ExportJobDto };
        setJobId(body.data.id);
      } else if (res.ok) {
        saveBlob(await res.blob(), fileNameFrom(res, `${exportKey}.${format.toLowerCase()}`));
      } else {
        const body = (await res.json().catch(() => null)) as {
          error?: { code?: string };
        } | null;
        setError(body?.error?.code === "FORBIDDEN" ? t("forbidden") : t("failed"));
      }
    } catch {
      setError(t("failed"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={ref} className="relative inline-flex flex-col items-end gap-1">
      <button
        type="button"
        className={buttonClasses({ variant: "secondary" })}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled || busy !== null}
        onClick={() => setOpen((o) => !o)}
      >
        {busy ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Download className="size-4" aria-hidden />
        )}
        {busy ? t("preparing") : t("export")}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute top-full right-0 z-20 mt-1 w-44 rounded-md border border-slate-200 bg-white py-1 shadow-lg"
        >
          {EXPORT_FORMATS.map((f) => {
            const Icon = ICONS[f];
            return (
              <button
                key={f}
                role="menuitem"
                type="button"
                onClick={() => void run(f)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
              >
                <Icon className="size-4 text-slate-500" aria-hidden />
                {t(`formats.${f}`)}
              </button>
            );
          })}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs text-red-700">
          {error}
        </p>
      )}
      {jobId && <JobStatus id={jobId} onDismiss={() => setJobId(null)} />}
    </div>
  );
}

function JobStatus({ id, onDismiss }: { id: string; onDismiss: () => void }) {
  const t = useTranslations("exports");
  const { data: cached } = exportsApi.endpoints.getExportJob.useQueryState(id);
  const finished = cached?.status === "DONE" || cached?.status === "FAILED";
  // Poll until the job finishes.
  const { data } = useGetExportJobQuery(id, { pollingInterval: finished ? 0 : 3000 });
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-2 text-xs",
        data?.status === "FAILED" ? "text-red-700" : "text-slate-600",
      )}
    >
      {data?.status === "DONE" ? (
        <a
          href={`/api/v1/exports/jobs/${id}/download`}
          className="text-brand-700 font-medium underline"
        >
          {t("ready", { rows: data.rowCount ?? 0 })}
        </a>
      ) : data?.status === "FAILED" ? (
        t("failed")
      ) : (
        <>
          <Loader2 className="size-3 animate-spin" aria-hidden />
          {t("queued")}
        </>
      )}
      {finished && (
        <button type="button" onClick={onDismiss} className="text-slate-500 underline">
          {t("dismiss")}
        </button>
      )}
    </p>
  );
}
