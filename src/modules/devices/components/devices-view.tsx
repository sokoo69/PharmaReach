"use client";

import { Lock, ShieldCheck } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useApproveDeviceMutation, useListDevicesQuery, useLockDeviceMutation } from "../api";
import type { DeviceStatus } from "../rules";
import type { DeviceDto } from "../schema";

const TONE: Record<DeviceStatus, "warning" | "brand" | "danger" | "neutral"> = {
  PENDING: "warning",
  ACTIVE: "brand",
  LOCKED: "danger",
  RETIRED: "neutral",
};
const FILTERS = ["PENDING", "ACTIVE", "LOCKED", "ALL"] as const;
type Filter = (typeof FILTERS)[number];

/** Admins: approve a field user's new phone, or lock a lost one remotely. */
export function DevicesView() {
  const t = useTranslations("devices");
  const tCommon = useTranslations("common");
  const errorMessage = useApiErrorMessage();
  const [filter, setFilter] = useState<Filter>("PENDING");
  const { data, error } = useListDevicesQuery(filter === "ALL" ? {} : { status: filter });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Button
            key={f}
            size="sm"
            variant={filter === f ? "primary" : "secondary"}
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
          >
            {t(`filters.${f}`)}
          </Button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      ) : !data ? (
        <p className="text-sm text-slate-500">{tCommon("loading")}</p>
      ) : data.length === 0 ? (
        <p className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-500">
          {t("empty")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {data.map((d) => (
            <DeviceRow key={d.id} device={d} />
          ))}
        </ul>
      )}
    </div>
  );
}

function DeviceRow({ device: d }: { device: DeviceDto }) {
  const t = useTranslations("devices");
  const format = useFormatter();
  const errorMessage = useApiErrorMessage();
  const [approve, approving] = useApproveDeviceMutation();
  const [lock, locking] = useLockDeviceMutation();
  const when = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeStyle: "short" });
  const name =
    d.os || d.browser
      ? t("label", { browser: d.browser || t("unknown"), os: d.os || t("unknown") })
      : t("unknownDevice");
  const error = approving.error ?? locking.error;
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-slate-200 bg-white p-4 text-sm">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-medium text-slate-900">
            {d.user.name}
            {d.user.phone && <span className="font-normal text-slate-500"> · {d.user.phone}</span>}
          </p>
          <p className="text-slate-700" title={d.userAgent ?? undefined}>
            {name}
          </p>
          <p className="text-xs text-slate-500">
            {t("seen", { first: when(d.firstSeenAt), last: when(d.lastSeenAt) })}
            {d.decided && ` · ${t("decidedBy", { name: d.decided.by, date: when(d.decided.at) })}`}
          </p>
        </div>
        <Badge tone={TONE[d.status]}>{t(`status.${d.status}`)}</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {d.status !== "ACTIVE" && (
          <Button
            size="sm"
            loading={approving.isLoading}
            disabled={locking.isLoading}
            onClick={() => {
              if (window.confirm(t("approveConfirm", { name: d.user.name }))) void approve(d.id);
            }}
          >
            <ShieldCheck className="size-4" aria-hidden />
            {t(d.status === "LOCKED" ? "unlock" : "approve")}
          </Button>
        )}
        {d.status !== "LOCKED" && d.status !== "RETIRED" && (
          <Button
            size="sm"
            variant="danger"
            loading={locking.isLoading}
            disabled={approving.isLoading}
            onClick={() => {
              if (window.confirm(t("lockConfirm", { name: d.user.name }))) void lock(d.id);
            }}
          >
            <Lock className="size-4" aria-hidden />
            {t("lock")}
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
    </li>
  );
}
