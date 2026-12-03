"use client";

import { Check, LogOut, Plus, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { flush } from "@/lib/offline/engine";
import { useOfflineProducts, useSyncMeta } from "@/lib/offline/hooks";
import { enqueue, newOpId, nowIso } from "@/lib/offline/outbox";
import { useGetDcrQuery } from "../api";
import { DCR_RESPONSES, type DcrResponse, type ReportInput, type ReportProduct } from "../schema";
import { PhotoCapture } from "./photo-capture";
import { SamplePicker, type SampleLine } from "@/modules/samples/components/sample-picker";
import { ProductPicker } from "./product-picker";
import type { LocalVisit } from "./use-visits";

type Line = Pick<
  ReportProduct,
  "productId" | "code" | "name" | "detailed" | "response" | "feedback"
>;
type Draft = { lines: Line[]; notes: string; samples: SampleLine[] };

const TONE: Record<DcrResponse, string> = {
  POSITIVE: "border-brand-600 bg-brand-600 text-white",
  NEUTRAL: "border-slate-600 bg-slate-600 text-white",
  NEGATIVE: "border-red-600 bg-red-600 text-white",
};

/**
 * Report of the open visit. The draft starts from the newest queued report (offline edits), else
 * from the server's copy, else empty. Saving and checking out both go through the write queue.
 */
export function VisitReport({
  userId,
  visit,
  onCheckOut,
}: {
  userId: string;
  visit: LocalVisit;
  onCheckOut: () => void;
}) {
  const { data: detail, isLoading } = useGetDcrQuery(visit.serverId ?? "", {
    skip: !visit.serverId,
  });
  const { data: products } = useOfflineProducts();
  if (visit.serverId && isLoading) return null;

  const queued = [...visit.queued].reverse().find((r) => r.op.type === "dcr.report");
  let draft: Draft = { lines: [], notes: "", samples: [] };
  if (queued && queued.op.type === "dcr.report") {
    const names = new Map((products ?? []).map((p) => [p.id, p]));
    draft = {
      notes: queued.op.payload.notes ?? "",
      samples: queued.op.payload.samples ?? [],
      lines: queued.op.payload.products.map((p) => ({
        productId: p.productId,
        code: names.get(p.productId)?.code ?? "",
        name: names.get(p.productId)?.name ?? p.productId,
        detailed: p.detailed ?? true,
        response: p.response ?? null,
        feedback: p.feedback ?? null,
      })),
    };
  } else if (detail) {
    draft = {
      lines: detail.products,
      notes: detail.notes ?? "",
      samples: detail.samples.map((s) => ({ batchId: s.batchId, qty: s.qty })),
    };
  }
  return (
    <Form
      key={`${visit.visit}-${queued?.opId ?? detail?.id ?? "new"}`}
      userId={userId}
      visit={visit}
      initial={draft}
      serverPhotoAt={detail?.photo?.at ?? null}
      onCheckOut={onCheckOut}
    />
  );
}

function Form({
  userId,
  visit,
  initial,
  serverPhotoAt,
  onCheckOut,
}: {
  userId: string;
  visit: LocalVisit;
  initial: Draft;
  serverPhotoAt: string | null;
  onCheckOut: () => void;
}) {
  const t = useTranslations("dcrReport");
  const { data: meta } = useSyncMeta();
  const [lines, setLines] = useState<Line[]>(initial.lines);
  const [notes, setNotes] = useState(initial.notes);
  const [samples, setSamples] = useState<SampleLine[]>(initial.samples);
  const [picking, setPicking] = useState(false);
  const [saved, setSaved] = useState(false);
  const isDoctor = visit.label.kind === "DOCTOR";
  const photoRequired = Boolean(meta?.rules?.photoRequired);
  const hasPhoto = Boolean(serverPhotoAt) || visit.queued.some((r) => r.op.type === "dcr.photo");
  const missingPhoto = photoRequired && !hasPhoto;

  const setLine = (id: string, patch: Partial<Line>) => {
    setSaved(false);
    setLines((ls) => ls.map((l) => (l.productId === id ? { ...l, ...patch } : l)));
  };

  const persist = async () => {
    const report: ReportInput = {
      notes,
      products: lines.map((l) => ({
        productId: l.productId,
        detailed: l.detailed,
        response: l.response,
        feedback: l.feedback,
      })),
      samples: isDoctor ? samples : [],
    };
    await enqueue({
      userId,
      visit: visit.visit,
      label: visit.label,
      op: {
        opId: newOpId(),
        type: "dcr.report",
        at: nowIso(),
        payload: { visit: visit.visit, ...report },
      },
    });
    setSaved(true);
    void flush(userId);
  };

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
                    aria-label={t("remove", { name: l.name })}
                    onClick={() => {
                      setSaved(false);
                      setLines((ls) => ls.filter((x) => x.productId !== l.productId));
                    }}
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
          onChange={(e) => {
            setSaved(false);
            setNotes(e.target.value);
          }}
          maxLength={2000}
          rows={3}
          placeholder={t("notesPlaceholder")}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm"
        />
      </label>
      {isDoctor && (
        <SamplePicker
          doctorId={visit.label.targetId}
          lines={samples}
          onChange={(next) => {
            setSaved(false);
            setSamples(next);
          }}
        />
      )}
      <PhotoCapture
        userId={userId}
        visit={visit}
        required={photoRequired}
        serverPhotoAt={serverPhotoAt}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="secondary" size="lg" onClick={() => void persist()}>
          {saved && <Check className="size-4" aria-hidden />}
          {saved ? t("savedOnPhone") : t("save")}
        </Button>
        <Button size="lg" disabled={missingPhoto} onClick={() => void persist().then(onCheckOut)}>
          <LogOut className="size-4" aria-hidden />
          {t("checkOut")}
        </Button>
      </div>
      {missingPhoto && <p className="text-sm text-amber-800">{t("photoNeeded")}</p>}
      {picking && (
        <ProductPicker
          selected={new Set(lines.map((l) => l.productId))}
          onToggle={(p, on) => {
            setSaved(false);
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
            );
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </div>
  );
}
