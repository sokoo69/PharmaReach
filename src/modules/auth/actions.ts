"use server";

import { redirect } from "next/navigation";
import { signIn, signOut } from "@/lib/auth";
import { safeRedirect, toLoginError, type LoginError } from "./login-errors";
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

export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
