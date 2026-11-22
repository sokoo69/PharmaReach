"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { LOCALE_COOKIE, LOCALES } from "./config";

const localeSchema = z.enum(LOCALES);

export async function setLocale(input: unknown): Promise<void> {
  const locale = localeSchema.parse(input);
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}
