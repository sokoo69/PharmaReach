"use client";

import { useFormatter, useTranslations } from "next-intl";
import { apiErrorReason, useApiErrorMessage } from "@/store/use-api-error";

export function useMoney() {
  const format = useFormatter();
  return (v: string) => format.number(Number(v), { style: "currency", currency: "BDT" });
}

const REASONS = ["not_linked", "wrong_status"] as const;

export function usePortalError() {
  const t = useTranslations("portal.errors");
  const generic = useApiErrorMessage();
  return (error: unknown) => {
    const reason = REASONS.find((r) => r === apiErrorReason(error));
    return reason ? t(reason) : generic(error);
  };
}

export function PortalError({ error }: { error: unknown }) {
  const message = usePortalError();
  return (
    <p role="alert" className="rounded-md bg-red-50 px-4 py-3 text-sm text-red-700">
      {message(error)}
    </p>
  );
}
