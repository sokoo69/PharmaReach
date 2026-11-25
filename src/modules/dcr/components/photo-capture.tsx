"use client";

import { Camera } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { isApiQueryError } from "@/store/use-api-error";
import { useUploadPhotoMutation } from "../api";
import { stampAndCompress } from "./photo";

const REASONS = ["photo_too_large", "photo_type", "visit_closed"] as const;

/** Takes (or retakes) the photo proof with the rear camera, stamps it and uploads it right away. */
export function PhotoCapture({
  visitId,
  label,
  photoAt,
  required,
}: {
  visitId: string;
  /** Burned into the image next to the time, e.g. the doctor's name. */
  label: string;
  photoAt: string | null;
  required: boolean;
}) {
  const t = useTranslations("dcrReport");
  const format = useFormatter();
  const input = useRef<HTMLInputElement>(null);
  const [upload, { isLoading, error }] = useUploadPhotoMutation();
  const [prepError, setPrepError] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setPrepError(false);
    try {
      const photo = await stampAndCompress(file, label);
      await upload({ id: visitId, photo });
    } catch {
      setPrepError(true);
    } finally {
      if (input.current) input.current.value = "";
    }
  };

  const reason = isApiQueryError(error)
    ? (error.data as { details?: { reason?: string } }).details?.reason
    : undefined;
  const known = REASONS.find((r) => r === reason);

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
        <Button
          variant="secondary"
          size="sm"
          onClick={() => input.current?.click()}
          loading={isLoading}
        >
          <Camera className="size-4" aria-hidden />
          {photoAt ? t("retake") : t("takePhoto")}
        </Button>
      </div>
      {photoAt && (
        // The photo is served by an authenticated route; `v` busts the cache after a retake.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={`/api/v1/dcr/${visitId}/photo?v=${encodeURIComponent(photoAt)}`}
          alt={t("photoAlt", { name: label })}
          className="max-h-56 w-full rounded-md object-cover"
        />
      )}
      {photoAt && (
        <p className="text-xs text-slate-500">
          {t("photoTaken", { time: format.dateTime(new Date(photoAt), { timeStyle: "short" }) })}
        </p>
      )}
      {(prepError || error) && (
        <p role="alert" className="text-sm text-red-700">
          {known ? t(`errors.${known}`) : t("errors.upload")}
        </p>
      )}
    </div>
  );
}
