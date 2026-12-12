import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { APP_TIME_ZONE } from "@/lib/dates";
import { LOCALE_COOKIE, toLocale } from "./config";
import { messagesFor } from "./messages";

/** Locale comes from a cookie (no URL prefix). Defaults to bn. */
export default getRequestConfig(async () => {
  const locale = toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return { locale, messages: messagesFor(locale), timeZone: APP_TIME_ZONE };
});
