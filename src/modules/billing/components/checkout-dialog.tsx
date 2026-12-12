"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Select } from "@/components/ui/select";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";
import { useStartCheckoutMutation } from "../api";
import { PROVIDERS, type PlanDto, type Provider } from "../schema";

const REASONS = [
  "already_paid",
  "amount_mismatch",
  "free_plan",
  "gateway_down",
  "no_gateway",
  "over_limit",
] as const;

export function useBillingError() {
  const t = useTranslations("billing.errors");
  const generic = useApiErrorMessage();
  return (error: unknown) => {
    const reason = REASONS.find((r) => r === apiErrorReason(error));
    return reason ? t(reason) : generic(error);
  };
}

/** Pick a gateway and go there to pay one month. */
export function CheckoutDialog({
  plan,
  renewal,
  onClose,
}: {
  plan: PlanDto;
  renewal: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("billing");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const errorMessage = useBillingError();
  const [provider, setProvider] = useState<Provider>("SSLCOMMERZ");
  const [start, { isLoading, isSuccess, error }] = useStartCheckoutMutation();
  const price = format.number(Number(plan.priceMonthly), { style: "currency", currency: "BDT" });

  const go = async () => {
    const res = await start({ planCode: plan.code, provider });
    if (!("error" in res) && res.data) window.location.assign(res.data.redirectUrl);
  };
  return (
    <Modal
      open
      title={t("checkoutTitle", { plan: plan.name })}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {tCommon("cancel")}
          </Button>
          <Button loading={isLoading || isSuccess} onClick={() => void go()}>
            {t("goPay")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4 text-sm">
        <p className="text-slate-700">
          {t(renewal ? "renewHelp" : "switchHelp", { price, plan: plan.name })}
        </p>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-red-700">
            {errorMessage(error)}
          </p>
        )}
        <Select
          label={t("payWith")}
          value={provider}
          onChange={(e) => setProvider(e.target.value as Provider)}
          options={PROVIDERS.map((p) => ({ value: p, label: t(`providers.${p}`) }))}
        />
      </div>
    </Modal>
  );
}
