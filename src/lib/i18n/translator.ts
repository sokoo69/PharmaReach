import { createTranslator } from "next-intl";
import { APP_TIME_ZONE } from "@/lib/dates";
import { toLocale } from "./config";
import { messagesFor } from "./messages";

/** Translator with dotted keys from the root, usable outside a request (worker, exports). */
export type LooseTranslator = (key: string, values?: Record<string, string | number>) => string;

export function translatorFor(value: string): LooseTranslator {
  const locale = toLocale(value);
  const t = createTranslator({ locale, messages: messagesFor(locale), timeZone: APP_TIME_ZONE });
  return t as unknown as LooseTranslator;
}
