"use client";

import { Clock, MapPin, Search } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { dhakaDate } from "@/lib/dates";
import { useOfflineDoctors } from "@/lib/offline/hooks";
import type { OfflineDoctor } from "@/modules/mpo/schema";
import { Button } from "@/components/ui/button";
import { weekdayOf } from "@/modules/tour-plans/rules";

const LIMIT = 50;

/** Offline doctor lookup (saved in IndexedDB): who sits where, and when, today. */
export function DoctorSearch({ onCheckIn }: { onCheckIn?: (doctor: OfflineDoctor) => void } = {}) {
  const t = useTranslations("mpo");
  const format = useFormatter();
  /** "18:30" in the reader's language. */
  const hour = (hhmm: string) =>
    format.dateTime(new Date(`1970-01-01T${hhmm}:00Z`), { timeStyle: "short", timeZone: "UTC" });
  const { data: doctors, loading } = useOfflineDoctors();
  const [q, setQ] = useState("");
  const weekday = weekdayOf(dhakaDate(new Date()));

  const matches = useMemo(() => {
    const term = q.trim().toLowerCase();
    const list = (doctors ?? []).filter(
      (d) => !term || `${d.name} ${d.specialty} ${d.territoryCode}`.toLowerCase().includes(term),
    );
    return { total: list.length, shown: list.slice(0, LIMIT) };
  }, [doctors, q]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
          aria-hidden
        />
        <Input
          type="search"
          aria-label={t("searchDoctors")}
          placeholder={t("searchDoctors")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-12 pl-9 text-base"
        />
      </div>
      {loading ? null : !doctors?.length ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t("noSavedDoctors")}
        </p>
      ) : (
        <>
          <ul className="flex flex-col gap-2">
            {matches.shown.map((d) => {
              const todayHours = d.chambers.flatMap((c) =>
                c.hours
                  .filter((h) => h.days.includes(weekday))
                  .map((h) => ({ chamber: c.name, ...h })),
              );
              return (
                <li key={d.id} className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="flex items-center gap-2">
                    <Badge>{d.doctorClass}</Badge>
                    <span className="flex-1 font-medium text-slate-900">{d.name}</span>
                    {onCheckIn && (
                      <Button size="sm" onClick={() => onCheckIn(d)}>
                        {t("checkIn")}
                      </Button>
                    )}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {d.specialty} · {d.degree} · {d.territoryCode}
                  </p>
                  {todayHours.length ? (
                    <ul className="mt-2 flex flex-col gap-1 text-sm text-slate-700">
                      {todayHours.map((h) => (
                        <li key={`${h.chamber}-${h.from}`} className="flex items-center gap-1.5">
                          <Clock className="text-brand-700 size-3.5" aria-hidden />
                          {hour(h.from)}–{hour(h.to)} · {h.chamber}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 flex items-center gap-1.5 text-sm text-slate-500">
                      <MapPin className="size-3.5" aria-hidden />
                      {t("notSittingToday")}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {matches.total > LIMIT && (
            <p className="text-center text-xs text-slate-500">
              {t("refineSearch", { shown: LIMIT, total: matches.total })}
            </p>
          )}
        </>
      )}
    </div>
  );
}
