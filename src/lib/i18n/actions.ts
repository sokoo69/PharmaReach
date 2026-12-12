"use server";

import { cookies } from "next/headers";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { auth } from "@/lib/auth";
import { unscopedDb } from "@/lib/db";
import { getRequestMeta } from "@/lib/request-meta";
import { LOCALE_COOKIE, LOCALES } from "./config";

const localeSchema = z.enum(LOCALES);

/**
 * Switches the UI language and numerals (cookie). When signed in it is also saved on the user, so emails and
 * SMS sent by the worker use it. A user may always change their own language: no permission.
 */
export async function setLocale(input: unknown): Promise<void> {
  const locale = localeSchema.parse(input);
  (await cookies()).set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  const user = (await auth())?.user;
  if (!user?.id) return;
  // Platform super admins have no tenant, hence the unscoped client; the id is the session's own.
  const { count } = await unscopedDb.user.updateMany({
    where: { id: user.id, locale: { not: locale } },
    data: { locale },
  });
  if (count) {
    await audit(
      { id: user.id, tenantId: user.impersonation ? null : user.tenantId },
      await getRequestMeta(),
      {
        entity: "User",
        entityId: user.id,
        action: "user.locale",
        after: { locale },
      },
    );
  }
}
