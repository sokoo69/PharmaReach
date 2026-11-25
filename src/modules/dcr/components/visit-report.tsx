"use client";

import { LogOut, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useSyncMeta } from "@/lib/offline/hooks";
import { isApiQueryError, useApiErrorMessage } from "@/store/use-api-error";
import { useGetDcrQuery, useSaveReportMutation } from "../api";
import { DCR_RESPONSES, type DcrDetail, type DcrResponse, type ReportProduct } from "../schema";
import { PhotoCapture } from "./photo-capture";
import { ProductPicker } from "./product-picker";

type Line = Pick<
  ReportProduct,
  "productId" | "code" | "name" | "detailed" | "response" | "feedback"
>;

/** Report of the open visit (loads it, then shows the form). */
export function VisitReport({ visitId, onCheckOut }: { visitId: string; onCheckOut: () => void }) {
  const { data } = useGetDcrQuery(visitId);
  if (!data) return null;
  return <Form key={data.id} visit={data} onCheckOut={onCheckOut} />;
}

const TONE: Record<DcrResponse, string> = {
  POSITIVE: "border-brand-600 bg-brand-600 text-white",
  NEUTRAL: "border-slate-600 bg-slate-600 text-white",
  NEGATIVE: "border-red-600 bg-red-600 text-white",
};

function Form({ visit, onCheckOut }: { visit: DcrDetail; onCheckOut: () => void }) {
  const t = useTranslations("dcrReport");
  const errorMessage = useApiErrorMessage();
  const { data: meta } = useSyncMeta();
  const [lines, setLines] = useState<Line[]>(visit.products);
  const [notes, setNotes] = useState(visit.notes ?? "");
  const [picking, setPicking] = useState(false);
  const [save, saveState] = useSaveReportMutation();
  const isDoctor = visit.target.kind === "DOCTOR";
  const photoRequired = Boolean(meta?.rules?.photoRequired);

  const setLine = (id: string, patch: Partial<Line>) =>
    setLines((ls) => ls.map((l) => (l.productId === id ? { ...l, ...patch } : l)));

  const persist = async () => {
    const body = {
      notes,
      products: lines.map((l) => ({
        productId: l.productId,
        detailed: l.detailed,
        response: l.response,
        feedback: l.feedback,
      })),
    };
    return "data" in (await save({ id: visit.id, body }));
  };
  const checkOut = async () => {
    if (await persist()) onCheckOut();
  };

  const reason = isApiQueryError(saveState.error)
    ? (saveState.error.data as { details?: { reason?: string } }).details?.reason
    : undefined;
  const missingPhoto = photoRequired && !visit.photo;

  return (
    <div className="flex flex-col gap-4 border-t border-slate-200 pt-4">
      {isDoctor && (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">{t("products")}</h3>
            <Button variant="secondary" size="sm" onClick={() => setPicking(true)}>
              <Plus className="size-4" aria-hidden />
              {t("addProducts")}
            </Button>
          </div>
          {lines.length === 0 && <p className="text-sm text-slate-500">{t("noProductsYet")}</p>}
          <ul className="flex flex-col gap-2">
            {lines.map((l) => (
              <li key={l.productId} className="flex flex-col gap-2 rounded-md bg-slate-50 p-3">
                <div className="flex items-center gap-2">
                  <span className="flex-1 font-medium text-slate-900">{l.name}</span>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setLines((ls) => ls.filter((x) => x.productId !== l.productId))}
                    aria-label={t("remove", { name: l.name })}
                  >
                    <X className="size-4" aria-hidden />
                  </Button>
                </div>
                <div
                  className="grid grid-cols-2 gap-1"
                  role="group"
                  aria-label={t("detailingKind")}
                >
                  {[true, false].map((d) => (
                    <button
                      key={String(d)}
                      type="button"
                      aria-pressed={l.detailed === d}
                      onClick={() => setLine(l.productId, { detailed: d })}
                      className={cn(
                        "h-10 rounded-md border text-sm font-medium",
                        l.detailed === d
                          ? "border-brand-600 text-brand-700 bg-white"
                          : "border-slate-200 text-slate-600",
                      )}
                    >
                      {t(d ? "detailed" : "reminder")}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-3 gap-1" role="group" aria-label={t("response")}>
                  {DCR_RESPONSES.map((r) => (
                    <button
                      key={r}
                      type="button"
                      aria-pressed={l.response === r}
                      onClick={() =>
                        setLine(l.productId, { response: l.response === r ? null : r })
                      }
                      className={cn(
                        "h-10 rounded-md border text-sm font-medium",
                        l.response === r ? TONE[r] : "border-slate-200 bg-white text-slate-700",
                      )}
                    >
                      {t(`responses.${r}`)}
                    </button>
                  ))}
                </div>
                <input
                  value={l.feedback ?? ""}
                  onChange={(e) => setLine(l.productId, { feedback: e.target.value })}
                  maxLength={500}
                  placeholder={t("feedbackPlaceholder")}
                  aria-label={t("feedback", { name: l.name })}
                  className="h-11 rounded-md border border-slate-300 bg-white px-3 text-sm"
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold text-slate-900">{t("notes")}</span>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={2000}
          rows={3}
          placeholder={t("notesPlaceholder")}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>
      <PhotoCapture
        visitId={visit.id}
        label={visit.target.name}
        photoAt={visit.photo?.at ?? null}
        required={photoRequired}
      />
      {saveState.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {reason === "photo_required" ? t("errors.photo_required") : errorMessage(saveState.error)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="secondary"
          size="lg"
          onClick={() => void persist()}
          loading={saveState.isLoading}
        >
          {t("save")}
        </Button>
        <Button
          size="lg"
          onClick={() => void checkOut()}
          disabled={missingPhoto}
          loading={saveState.isLoading}
        >
          <LogOut className="size-4" aria-hidden />
          {t("checkOut")}
        </Button>
      </div>
      {missingPhoto && <p className="text-sm text-amber-800">{t("photoNeeded")}</p>}
      {picking && (
        <ProductPicker
          selected={new Set(lines.map((l) => l.productId))}
          onToggle={(p, on) =>
            setLines((ls) =>
              on
                ? [
                    ...ls,
                    {
                      productId: p.id,
                      code: p.code,
                      name: p.name,
                      detailed: true,
                      response: null,
                      feedback: null,
                    },
                  ]
                : ls.filter((l) => l.productId !== p.id),
            )
          }
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
