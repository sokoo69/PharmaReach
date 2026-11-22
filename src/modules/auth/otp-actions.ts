"use server";

import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { signIn } from "@/lib/auth";
import { getRequestMeta } from "@/lib/request-meta";
import { safeRedirect, toLoginError, type LoginError } from "./login-errors";
import { otpCodeSchema, otpRequestSchema } from "./schema";
import { OTP_TTL_SEC, requestLoginOtp } from "./service/otp";

export type OtpRequestState = { status: "idle" | "sent"; phone: string; error: LoginError | null };
export type OtpLoginState = { error: LoginError | null };

export async function requestOtpAction(
  _prev: OtpRequestState,
  formData: FormData,
): Promise<OtpRequestState> {
  const input = String(formData.get("phone") ?? "");
  const parsed = otpRequestSchema.safeParse({ phone: input });
  if (!parsed.success) return { status: "idle", phone: input, error: "invalidPhone" };

  const { phone } = parsed.data;
  const t = await getTranslations("sms");
  try {
    const { ip } = await getRequestMeta();
    const result = await requestLoginOtp(phone, ip, (code) =>
      t("otpLogin", { code, minutes: OTP_TTL_SEC / 60 }),
    );
    if (result === "rate_limited") return { status: "idle", phone: input, error: "rateLimited" };
  } catch (err) {
    console.error("[auth] OTP request failed", err);
    return { status: "idle", phone: input, error: "unavailable" };
  }
  return { status: "sent", phone, error: null };
}

export async function otpLoginAction(
  _prev: OtpLoginState,
  formData: FormData,
): Promise<OtpLoginState> {
  const phone = String(formData.get("phone") ?? "");
  const code = otpCodeSchema.safeParse(formData.get("code"));
  if (!code.success) return { error: "invalid" };

  const target = safeRedirect(formData.get("callbackUrl"));
  let error: LoginError | null = null;
  try {
    await signIn("otp", { phone, code: code.data, redirectTo: target });
  } catch (err) {
    error = toLoginError(err);
    if (!error) throw err;
  }
  if (error === "twoFactorRequired")
    redirect(`/login/2fa?callbackUrl=${encodeURIComponent(target)}`);
  return { error };
}
