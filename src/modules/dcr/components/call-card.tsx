"use client";

import { CalendarCheck, CalendarX, Clock, ExternalLink, MapPin, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { dayToDate } from "@/lib/dates";
import type { DcrDetail } from "../schema";

const RESPONSE_TONE = { POSITIVE: "brand", NEUTRAL: "neutral", NEGATIVE: "danger" } as const;

/** OpenStreetMap link for a point (no API key, no tracking script). */
const osm = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=18/${lat}/${lng}`;

/** One visit, fully: target, times, verdict, plan link, products with feedback, notes, photo, GPS. */
export function CallCard({
  call,
  showPerson = false,
  linkToDetail = false,
}: {
  call: DcrDetail;
  showPerson?: boolean;
  linkToDetail?: boolean;
}) {
  const t = useTranslations("dcrList");
  const tCommon = useTranslations("common");
  const tReport = useTranslations("dcrReport");
  const tDcr = useTranslations("dcr");
  const tSamples = useTranslations("dcrSamples");
  const format = useFormatter();
  const time = (iso: string) => format.dateTime(new Date(iso), { timeStyle: "short" });
  const c = call.flags.checkIn;
  const signals = [
    (c.zeroAccuracy || call.flags.checkOut?.zeroAccuracy) && tDcr("signals.zeroAccuracy"),
    (c.repeatedCoordsOf ||
      call.flags.checkOut?.repeatedCoordsOf ||
      call.flags.checkOut?.sameAsCheckIn) &&
      tDcr("signals.repeatedCoords"),
  ].filter((s): s is string => Boolean(s));

  return (
    <article className="flex break-inside-avoid flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <header className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            {call.target.doctorClass && <Badge>{call.target.doctorClass}</Badge>}
            {linkToDetail ? (
              <Link href={`/dcr/${call.id}`} className="text-brand-700 hover:underline">
                {call.target.name}
              </Link>
            ) : (
              call.target.name
            )}
          </h3>
          <p className="text-slate-600">
            {[call.target.specialty, call.target.place, call.target.territoryCode]
              .filter(Boolean)
              .join(" · ")}
            {showPerson && ` · ${call.mpo.name}`}
          </p>
        </div>
        <Badge tone={call.valid ? "brand" : "danger"}>
          {tDcr(call.valid ? "valid" : "invalid")}
        </Badge>
      </header>

      <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700">
        <span className="inline-flex items-center gap-1">
          <Clock className="size-3.5 text-slate-400" aria-hidden />
          {time(call.checkInAt)}–{call.checkOutAt ? time(call.checkOutAt) : t("open")}
          {call.durationMin !== null && ` (${t("minutes", { count: call.durationMin })})`}
        </span>
        <span className="inline-flex items-center gap-1">
          {call.plan ? (
            <CalendarCheck className="text-brand-700 size-3.5" aria-hidden />
          ) : (
            <CalendarX className="size-3.5 text-amber-600" aria-hidden />
          )}
          {call.plan
            ? t("plannedFor", {
                date: format.dateTime(dayToDate(call.plan.date), {
                  dateStyle: "medium",
                  timeZone: "UTC",
                }),
              })
            : t("unplanned")}
        </span>
      </div>

      {!call.valid && (
        <ul className="text-red-700">
          {c.reasons.map((r) => (
            <li key={r}>
              {r === "OUTSIDE_RADIUS"
                ? tDcr("reasons.OUTSIDE_RADIUS", {
                    distance: call.distanceM ?? 0,
                    radius: call.rules.radiusM,
                  })
                : tDcr("reasons.LOW_ACCURACY", {
                    accuracy: Math.round(c.accuracyM),
                    limit: call.rules.maxAccuracyM,
                  })}
            </li>
          ))}
        </ul>
      )}
      {signals.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {signals.map((s) => (
            <Badge key={s} tone="warning">
              {s}
            </Badge>
          ))}
        </div>
      )}

      {call.products.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className="font-medium text-slate-900">{tReport("products")}</h4>
          <ul className="flex flex-col gap-1.5">
            {call.products.map((p) => (
              <li key={p.productId} className="flex flex-wrap items-center gap-2">
                <span className="font-medium text-slate-900">{p.name}</span>
                <Badge>{tReport(p.detailed ? "detailed" : "reminder")}</Badge>
                {p.response && (
                  <Badge tone={RESPONSE_TONE[p.response]}>
                    {tReport(`responses.${p.response}`)}
                  </Badge>
                )}
                {p.feedback && <span className="w-full text-slate-600">“{p.feedback}”</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {call.samples.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <h4 className="font-medium text-slate-900">
            {tSamples(call.samples[0].issued ? "given" : "planned")}
          </h4>
          <ul className="flex flex-col gap-1">
            {call.samples.map((s) => (
              <li key={s.batchId} className="text-slate-700">
                {tSamples("line", { product: s.product.name, batch: s.batchNo, qty: s.qty })}
              </li>
            ))}
          </ul>
        </div>
      )}
      {call.notes && (
        <p className="flex gap-2 rounded-md bg-slate-50 p-2 whitespace-pre-line text-slate-700">
          <MessageSquare className="mt-0.5 size-4 shrink-0 text-slate-400" aria-hidden />
          {call.notes}
        </p>
      )}
      {call.photo && (
        <figure className="flex flex-col gap-1">
          {/* eslint-disable-next-line @next/next/no-img-element -- private image from an authenticated route */}
          <img
            src={`/api/v1/dcr/${call.id}/photo?v=${encodeURIComponent(call.photo.at)}`}
            alt={tReport("photoAlt", { name: call.target.name })}
            className="max-h-72 w-full rounded-md bg-slate-100 object-contain"
            loading="lazy"
          />
          <figcaption className="text-xs text-slate-500">
            {tReport("photoTaken", { time: time(call.photo.at) })}
          </figcaption>
        </figure>
      )}

      <dl className="grid grid-cols-1 gap-1 text-xs text-slate-600 sm:grid-cols-2">
        <div className="flex items-center gap-1">
          <MapPin className="size-3.5 text-slate-400" aria-hidden />
          <dt>{t("checkInAt")}</dt>
          <dd>
            <a
              href={osm(call.checkIn.lat, call.checkIn.lng)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 hover:underline"
            >
              {call.distanceM === null ? "—" : tCommon("meters", { n: call.distanceM })} ·{" "}
              {tCommon("accuracyMeters", { n: Math.round(call.checkIn.accuracyM) })}
              <ExternalLink className="size-3" aria-hidden />
            </a>
          </dd>
        </div>
        {call.checkOut && (
          <div className="flex items-center gap-1">
            <MapPin className="size-3.5 text-slate-400" aria-hidden />
            <dt>{t("checkOutAt")}</dt>
            <dd>
              <a
                href={osm(call.checkOut.lat, call.checkOut.lng)}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
              >
                {call.checkOutDistanceM === null
                  ? "—"
                  : tCommon("meters", { n: call.checkOutDistanceM })}
                {call.checkOut.accuracyM !== null &&
                  ` · ${tCommon("accuracyMeters", { n: Math.round(call.checkOut.accuracyM) })}`}
                <ExternalLink className="size-3" aria-hidden />
              </a>
            </dd>
          </div>
        )}
      </dl>
    </article>
  );
}
