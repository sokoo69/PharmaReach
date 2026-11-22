"use server";

import { redirect } from "next/navigation";
import { signIn } from "@/lib/auth";
import { safeRedirect, toLoginError, type LoginError } from "./login-errors";
import { secondFactorCodeSchema } from "./schema";

export type TwoFactorLoginState = { error: LoginError | null };

export async function twoFactorLoginAction(
  _prev: TwoFactorLoginState,
  formData: FormData,
): Promise<TwoFactorLoginState> {
  const code = secondFactorCodeSchema.safeParse(formData.get("code"));
  if (!code.success) return { error: "invalid" };

  let error: LoginError | null = null;
  try {
    await signIn("two-factor", {
      code: code.data,
      redirectTo: safeRedirect(formData.get("callbackUrl")),
    });
  } catch (err) {
    error = toLoginError(err);
    if (!error) throw err;
  }
  // Expired or locked out: the pending login is gone, start over.
  if (error === "twoFactorExpired") redirect("/login?code=2fa_expired");
  return { error };
}
