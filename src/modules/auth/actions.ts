"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "@/lib/auth";
import { DEVICE_CODES, safeRedirect, toLoginError, type LoginError } from "./login-errors";
import { loginSchema } from "./schema";

export type LoginState = { error: LoginError | null; email: string };

function twoFactorUrl(target: string): string {
  return `/login/2fa?callbackUrl=${encodeURIComponent(target)}`;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const parsed = loginSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { error: "invalid", email };

  const target = safeRedirect(formData.get("callbackUrl"));
  let error: LoginError | null = null;
  try {
    await signIn("credentials", { ...parsed.data, redirectTo: target });
  } catch (err) {
    error = toLoginError(err);
    if (!error) throw err; // the success redirect is thrown as NEXT_REDIRECT
  }
  if (error === "twoFactorRequired") redirect(twoFactorUrl(target));
  return { error, email };
}

export async function googleLoginAction(formData: FormData): Promise<void> {
  await signIn("google", { redirectTo: safeRedirect(formData.get("callbackUrl")) });
}

/** `code`: why the session ended, shown on the login page (remote lock, device replaced). */
export async function logoutAction(code?: string): Promise<void> {
  const known = DEVICE_CODES.find((c) => c === code);
  await signOut({ redirectTo: known ? `/login?code=${known}` : "/login" });
}
