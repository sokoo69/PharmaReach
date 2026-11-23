"use client";

import { LocateFixed } from "lucide-react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { inBangladesh, type LatLng } from "@/lib/geo";

// Leaflet needs `window`: load the map in the browser only.
const MapPicker = dynamic(() => import("./map-picker"), {
  ssr: false,
  loading: () => <div className="h-64 animate-pulse rounded-md bg-slate-100" />,
});

type Props = {
  value: LatLng | null;
  onChange: (p: LatLng) => void;
  readOnly?: boolean;
  /** Validation message from the parent form. */
  error?: string;
  label?: string;
};

/** Map pin + "use my location" (GPS), limited to Bangladesh. Coordinates are rounded to 6 dp (~0.1 m). */
export function LocationField({ value, onChange, readOnly = false, error, label }: Props) {
  const t = useTranslations("map");
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);

  const setPin = (p: LatLng) => {
    setLocateError(null);
    onChange({ lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)) });
  };

  const locate = () => {
    if (!navigator.geolocation) return setLocateError(t("noGeolocation"));
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (inBangladesh(p)) setPin(p);
        else setLocateError(t("outsideBangladesh"));
      },
      () => {
        setLocating(false);
        setLocateError(t("locationDenied"));
      },
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };

  const message =
    locateError ??
    error ??
    (value
      ? t("pinAt", { lat: value.lat.toFixed(5), lng: value.lng.toFixed(5) })
      : t(readOnly ? "noPin" : "pinHint"));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{label ?? t("location")}</span>
        {!readOnly && (
          <Button variant="secondary" size="sm" onClick={locate} loading={locating}>
            <LocateFixed className="size-4" aria-hidden />
            {t("useMyLocation")}
          </Button>
        )}
      </div>
      <MapPicker
        value={value}
        onChange={setPin}
        readOnly={readOnly}
        label={label ?? t("location")}
      />
      <p
        role={locateError || error ? "alert" : undefined}
        className={cn("text-sm", locateError || error ? "text-red-600" : "text-slate-500")}
      >
        {message}
      </p>
    </div>
  );
}
