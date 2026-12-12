"use client";

import { useRouter } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useApiErrorMessage } from "@/store/use-api-error";
import { useSetStubOutcomeMutation } from "../api";
import type { Provider } from "../schema";

/** Simulated gateway page: no money moves, the tester picks the outcome. */
export function StubPay({
  reference,
  amount,
  planName,
  provider,
}: {
  reference: string;
  amount: string;
  planName: string;
  provider: Provider;
}) {
  const t = useTranslations("billing");
  const format = useFormatter();
  const router = useRouter();
  const errorMessage = useApiErrorMessage();
  const [setOutcome, { isLoading, error }] = useSetStubOutcomeMutation();
  const choose = async (paid: boolean) => {
    const res = await setOutcome({ reference, paid });
    if (!("error" in res)) router.push(`/subscription?payment=${encodeURIComponent(reference)}`);
  };
  return (
    <section className="mx-auto flex max-w-md flex-col gap-4 rounded-lg border border-slate-200 bg-white p-6">
      <h1 className="text-lg font-semibold text-slate-900">{t("stubTitle")}</h1>
      <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">{t("stubNote")}</p>
      <dl className="flex flex-col gap-1 text-sm">
        {[
          [t("payWith"), t(`providers.${provider}`)],
          [t("plan"), planName],
          [t("amount"), format.number(Number(amount), { style: "currency", currency: "BDT" })],
          [t("reference"), reference],
        ].map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-slate-500">{label}</dt>
            <dd className="font-medium break-all text-slate-900">{value}</dd>
          </div>
        ))}
      </dl>
      {error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <div className="flex gap-3">
        <Button loading={isLoading} onClick={() => void choose(true)}>
          {t("stubPay")}
        </Button>
        <Button variant="secondary" disabled={isLoading} onClick={() => void choose(false)}>
          {t("stubFail")}
        </Button>
      </div>
    </section>
  );
}
