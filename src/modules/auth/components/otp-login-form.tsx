"use client";

import { useTranslations } from "next-intl";
import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  otpLoginAction,
  requestOtpAction,
  type OtpLoginState,
  type OtpRequestState,
} from "../otp-actions";

const initialRequest: OtpRequestState = { status: "idle", phone: "", error: null };
const initialLogin: OtpLoginState = { error: null };

export function OtpLoginForm({ callbackUrl }: { callbackUrl?: string }) {
  const t = useTranslations("auth");
  const [request, requestAction, sending] = useActionState(requestOtpAction, initialRequest);
  const [login, loginAction, verifying] = useActionState(otpLoginAction, initialLogin);
  const [editing, setEditing] = useState(false);

  const error = request.status === "sent" && !editing ? login.error : request.error;
  const alert = error && (
    <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
      {t(`errors.${error}`)}
    </p>
  );

  if (request.status === "sent" && !editing) {
    return (
      <form action={loginAction} className="flex flex-col gap-4" noValidate>
        <input type="hidden" name="phone" value={request.phone} />
        {callbackUrl && <input type="hidden" name="callbackUrl" value={callbackUrl} />}
        <p className="text-sm text-slate-600" aria-live="polite">
          {t("codeSentTo", { phone: request.phone })}
        </p>
        {alert}
        <Input
          name="code"
          label={t("code")}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
        />
        <Button type="submit" size="lg" loading={verifying} className="w-full">
          {t("verify")}
        </Button>
        <Button variant="ghost" onClick={() => setEditing(true)}>
          {t("changePhone")}
        </Button>
      </form>
    );
  }

  return (
    <form
      action={requestAction}
      onSubmit={() => setEditing(false)}
      className="flex flex-col gap-4"
      noValidate
    >
      {alert}
      <Input
        name="phone"
        type="tel"
        label={t("phone")}
        hint={t("phoneHint")}
        inputMode="tel"
        autoComplete="tel"
        defaultValue={request.phone}
        required
      />
      <Button type="submit" size="lg" loading={sending} className="w-full">
        {t("sendCode")}
      </Button>
    </form>
  );
}
