"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn, signOut } from "@/lib/auth";
import { loginSchema } from "./schema";

export type LoginError = "invalid" | "rateLimited" | "unavailable";
export type LoginState = { error: LoginError | null; email: string };

const DEFAULT_REDIRECT = "/dashboard";

/** Only same-origin relative paths; prevents open redirects. */
function safeRedirect(value: FormDataEntryValue | null): string {
  if (typeof value !== "string" || !value.startsWith("/")) return DEFAULT_REDIRECT;
  if (value.startsWith("//") || value.startsWith("/\\") || value.startsWith("/login")) {
    return DEFAULT_REDIRECT;
  }
  return value;
}

export async function loginAction(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "");
  const parsed = loginSchema.safeParse({ email, password: formData.get("password") });
  if (!parsed.success) return { error: "invalid", email };

  try {
    await signIn("credentials", {
      ...parsed.data,
      redirectTo: safeRedirect(formData.get("callbackUrl")),
    });
  } catch (err) {
    if (err instanceof AuthError) {
      const code = err instanceof CredentialsSignin ? err.code : undefined;
      const error: LoginError =
        code === "rate_limited"
          ? "rateLimited"
          : code === "unavailable"
            ? "unavailable"
            : "invalid";
      return { error, email };
    }
    throw err; // the success redirect is thrown as NEXT_REDIRECT
  }
  return { error: null, email };
}

export async function logoutAction(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
