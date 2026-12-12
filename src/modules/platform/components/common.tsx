"use client";

import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { SubscriptionState } from "@/modules/billing/plans";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";

export const STATE_TONE: Record<SubscriptionState, "neutral" | "brand" | "warning" | "danger"> = {
  FREE: "neutral",
  TRIALING: "brand",
  ACTIVE: "brand",
  PAST_DUE: "warning",
  EXPIRED: "danger",
};

const REASONS = ["code_taken", "free_plan", "past_day", "price_needed", "wrong_status"] as const;

export function ErrorNote({ error }: { error: unknown }) {
  const t = useTranslations("platform.errors");
  const generic = useApiErrorMessage();
  if (!error) return null;
  const reason = REASONS.find((r) => r === apiErrorReason(error));
  return (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {reason ? t(reason) : generic(error)}
    </p>
  );
}

export function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

export function Stat({
  label,
  value,
  note,
  warn,
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  warn?: boolean;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border p-4",
        warn ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white",
      )}
    >
      <dt className="text-sm text-slate-500">{label}</dt>
      <dd className="mt-1 text-2xl font-semibold text-slate-900 tabular-nums">{value}</dd>
      {note && <dd className="text-xs text-slate-500">{note}</dd>}
    </div>
  );
}
