"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { twoFactorLoginAction, type TwoFactorLoginState } from "../two-factor-actions";

const initialState: TwoFactorLoginState = { error: null };

export function TwoFactorForm({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations();
  const [state, formAction, pending] = useActionState(twoFactorLoginAction, initialState);

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      {callbackUrl && <input type="hidden" name="callbackUrl" value={callbackUrl} />}
      {state.error && (
        <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
          {t(`auth.errors.${state.error}`)}
        </p>
      )}
      <Input
        name="code"
        label={t("twoFactor.code")}
        autoComplete="one-time-code"
        autoCapitalize="none"
        spellCheck={false}
        maxLength={9}
        required
        autoFocus
      />
      <Button type="submit" size="lg" loading={pending} className="w-full">
        {t("twoFactor.submit")}
      </Button>
    </form>
  );
}
