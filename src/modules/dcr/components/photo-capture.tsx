"use client";

import { Camera } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { flush } from "@/lib/offline/engine";
import { enqueue, newOpId, nowIso } from "@/lib/offline/outbox";
import type { LocalVisit } from "./use-visits";
import { stampAndCompress } from "./photo";

/** The file's own time: now for a fresh photo, older for one picked from the gallery. */
const fileTime = (file: File): string | undefined =>
  file.lastModified > 0 ? new Date(file.lastModified).toISOString() : undefined;

/**
 * Photo proof: rear camera → stamped (Dhaka time + name) and shrunk on the phone → queued with the
 * visit's other writes. Shows the queued photo until the server's copy is there.
 */
export function PhotoCapture({
  userId,
  visit,
  required,
  serverPhotoAt,
}: {
  userId: string;
  visit: LocalVisit;
  required: boolean;
  /** When the synced photo was taken (from the visit detail), or null if there is none. */
  serverPhotoAt: string | null;
}) {
  const t = useTranslations("dcrReport");
  const format = useFormatter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const queued = [...visit.queued].reverse().find((r) => r.op.type === "dcr.photo" && r.file);
  const localUrl = useMemo(
    () => (queued?.file ? URL.createObjectURL(queued.file) : null),
    [queued],
  );
  useEffect(() => () => void (localUrl && URL.revokeObjectURL(localUrl)), [localUrl]);
  const takenAt = queued?.op.at ?? serverPhotoAt;

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setFailed(false);
    setBusy(true);
    try {
      const blob = await stampAndCompress(file, visit.label.name);
      await enqueue({
        userId,
        visit: visit.visit,
        label: visit.label,
        file: blob,
        op: {
          opId: newOpId(),
          type: "dcr.photo",
          at: nowIso(),
          payload: { visit: visit.visit, fileAt: fileTime(file) },
        },
      });
      void flush(userId);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">
          {t("photo")}{" "}
          {required ? (
            <span className="text-red-700">{t("required")}</span>
          ) : (
            <span className="text-slate-500">{t("optional")}</span>
          )}
        </span>
        <input
          ref={input}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          onChange={(e) => void onFile(e.target.files?.[0])}
        />
        <Button variant="secondary" size="sm" onClick={() => input.current?.click()} loading={busy}>
          <Camera className="size-4" aria-hidden />
          {takenAt ? t("retake") : t("takePhoto")}
        </Button>
      </div>
      {localUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- local blob of the queued photo
        <img
          src={localUrl}
          alt={t("photoAlt", { name: visit.label.name })}
          className="max-h-56 w-full rounded-md object-cover"
        />
      ) : (
        visit.serverId &&
        serverPhotoAt && (
          <ServerPhoto id={visit.serverId} at={serverPhotoAt} name={visit.label.name} />
        )
      )}
      {takenAt && (
        <p className="text-xs text-slate-500">
          {t("photoTaken", { time: format.dateTime(new Date(takenAt), { timeStyle: "short" }) })}
        </p>
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {t("errors.upload")}
        </p>
      )}
    </div>
  );
}

/** The synced photo, from the authenticated route (`v` refreshes it after a retake). */
function ServerPhoto({ id, at, name }: { id: string; at: string; name: string }) {
  const t = useTranslations("dcrReport");
  return (
    // eslint-disable-next-line @next/next/no-img-element -- private image from an authenticated route
    <img
      src={`/api/v1/dcr/${id}/photo?v=${encodeURIComponent(at)}`}
      alt={t("photoAlt", { name })}
      className="max-h-56 w-full rounded-md object-cover"
    />
  );
}
