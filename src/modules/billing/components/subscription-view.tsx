"use client";

import { Check, Minus } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { useBillingOverviewQuery, useConfirmPaymentMutation } from "../api";
import { PLAN_FEATURE_KEYS, type SubscriptionState } from "../plans";
import type { BillingOverview, PlanDto } from "../schema";
import { CheckoutDialog, useBillingError } from "./checkout-dialog";
import { InvoiceList } from "./invoice-list";

const TONE: Record<SubscriptionState, "neutral" | "brand" | "warning" | "danger"> = {
  FREE: "neutral",
  TRIALING: "brand",
  ACTIVE: "brand",
  PAST_DUE: "warning",
  EXPIRED: "danger",
};

export function SubscriptionView({ payment }: { payment: string | null }) {
  const t = useTranslations("billing");
  const errorMessage = useBillingError();
  const { data, error } = useBillingOverviewQuery();
  const [buying, setBuying] = useState<PlanDto | null>(null);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      {payment && <PaymentNotice reference={payment} />}
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      {!data && !error && <p className="text-sm text-slate-500">{t("loading")}</p>}
      {data && (
        <>
          <CurrentPlan data={data} />
          <section className="flex flex-col gap-3">
            <h2 className="text-base font-semibold text-slate-900">{t("plansTitle")}</h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {data.plans.map((p) => (
                <PlanCard key={p.code} plan={p} data={data} onBuy={() => setBuying(p)} />
              ))}
            </div>
            <p className="text-xs text-slate-500">
              {data.canPay ? t("plansHint") : t("noGateway")}
            </p>
          </section>
        </>
      )}
      <InvoiceList />
      {buying && data && (
        <CheckoutDialog
          plan={buying}
          renewal={data.subscribed?.code === buying.code && data.state !== "EXPIRED"}
          onClose={() => setBuying(null)}
        />
      )}
    </div>
  );
}

/** Back from the gateway: ask the server for the real outcome (once). */
function PaymentNotice({ reference }: { reference: string }) {
  const t = useTranslations("billing");
  const errorMessage = useBillingError();
  const [confirm, { data, error, isLoading }] = useConfirmPaymentMutation();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    void confirm(reference);
  }, [confirm, reference]);

  if (error) {
    return (
      <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
        {errorMessage(error)}
      </p>
    );
  }
  if (!data) return <p className="text-sm text-slate-500">{t("checking")}</p>;
  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-md px-4 py-3 text-sm",
        data.status === "SUCCEEDED"
          ? "bg-brand-50 text-brand-700"
          : data.status === "FAILED"
            ? "bg-red-50 text-red-700"
            : "bg-amber-50 text-amber-900",
      )}
    >
      {t(`paymentStatus.${data.status}`, { plan: data.planName })}
      {data.status === "PENDING" && (
        <Button
          size="sm"
          variant="secondary"
          loading={isLoading}
          onClick={() => void confirm(reference)}
        >
          {t("checkAgain")}
        </Button>
      )}
    </div>
  );
}

function CurrentPlan({ data }: { data: BillingOverview }) {
  const t = useTranslations("billing");
  const format = useFormatter();
  const rules = data.plans.find((p) => p.code === data.active.code);
  const end = data.subscribed?.periodEnd;
  const when = end ? format.dateTime(new Date(end), { dateStyle: "medium" }) : "";
  const line =
    data.state === "FREE"
      ? t("line.FREE")
      : data.state === "ACTIVE" && !end
        ? t("line.OPEN_ENDED")
        : t(`line.${data.state}`, { plan: data.subscribed?.name ?? "", when });
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-base font-semibold text-slate-900">{data.active.name}</h2>
        <Badge tone={TONE[data.state]}>{t(`state.${data.state}`)}</Badge>
      </div>
      <p className="text-sm text-slate-600">{line}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <UsageBar label={t("users")} used={data.usage.users} max={rules?.maxUsers ?? null} />
        <UsageBar label={t("mpos")} used={data.usage.mpos} max={rules?.maxMpos ?? null} />
      </div>
    </section>
  );
}

function UsageBar({ label, used, max }: { label: string; used: number; max: number | null }) {
  const t = useTranslations("billing");
  const full = max !== null && used >= max;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <div className="flex justify-between gap-3">
        <span className="text-slate-600">{label}</span>
        <span className="font-medium text-slate-900 tabular-nums">
          {max === null ? t("usedUnlimited", { used }) : t("usedOf", { used, max })}
        </span>
      </div>
      {max !== null && (
        <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
          <div
            className={cn("h-full rounded-full", full ? "bg-amber-500" : "bg-brand-600")}
            style={{ width: `${Math.min(100, (used / Math.max(1, max)) * 100)}%` }}
          />
        </div>
      )}
    </div>
  );
}

function PlanCard({
  plan,
  data,
  onBuy,
}: {
  plan: PlanDto;
  data: BillingOverview;
  onBuy: () => void;
}) {
  const t = useTranslations("billing");
  const format = useFormatter();
  const current = data.active.code === plan.code;
  const free = Number(plan.priceMonthly) === 0;
  // An open-ended plan (set by the platform) has nothing to renew.
  const openEnded = current && data.state === "ACTIVE" && !data.subscribed?.periodEnd;
  const tooSmall =
    (plan.maxUsers !== null && data.usage.users > plan.maxUsers) ||
    (plan.maxMpos !== null && data.usage.mpos > plan.maxMpos);
  return (
    <article
      className={cn(
        "flex flex-col gap-3 rounded-lg border bg-white p-4",
        current ? "border-brand-600" : "border-slate-200",
      )}
    >
      <div className="flex items-center gap-2">
        <h3 className="font-semibold text-slate-900">{plan.name}</h3>
        {current && <Badge tone="brand">{t("current")}</Badge>}
      </div>
      <p className="text-xl font-semibold text-slate-900 tabular-nums">
        {free
          ? t("free")
          : t("perMonth", {
              price: format.number(Number(plan.priceMonthly), {
                style: "currency",
                currency: "BDT",
                maximumFractionDigits: 0,
              }),
            })}
      </p>
      <ul className="flex flex-1 flex-col gap-1.5 text-sm text-slate-700">
        <li>
          {plan.maxUsers === null ? t("usersUnlimited") : t("usersUpTo", { max: plan.maxUsers })}
        </li>
        <li>{plan.maxMpos === null ? t("mposUnlimited") : t("mposUpTo", { max: plan.maxMpos })}</li>
        {PLAN_FEATURE_KEYS.map((f) => {
          const has = plan.features.includes(f);
          return (
            <li key={f} className={cn("flex items-center gap-2", !has && "text-slate-400")}>
              {has ? (
                <Check className="text-brand-600 size-4 shrink-0" aria-hidden />
              ) : (
                <Minus className="size-4 shrink-0" aria-hidden />
              )}
              {t(`features.${f}`)}
              {!has && <span className="sr-only">{t("notIncluded")}</span>}
            </li>
          );
        })}
      </ul>
      {!free && !openEnded && data.canPay && (
        <>
          <Button variant={current ? "secondary" : "primary"} disabled={tooSmall} onClick={onBuy}>
            {current && data.state !== "TRIALING" ? t("renew") : t("choose")}
          </Button>
          {tooSmall && <p className="text-xs text-slate-500">{t("tooSmall")}</p>}
        </>
      )}
    </article>
  );
}
