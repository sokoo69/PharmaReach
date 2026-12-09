import { createTranslator } from "next-intl";
import { isLocale, DEFAULT_LOCALE } from "./config";
import { messages } from "./messages";

/** Translator with dotted keys from the root, usable outside a request (worker, exports). */
export type LooseTranslator = (key: string, values?: Record<string, string | number>) => string;

export function translatorFor(locale: string): LooseTranslator {
  const l = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = createTranslator({ locale: l, messages: messages[l], timeZone: "Asia/Dhaka" });
  return t as unknown as LooseTranslator;
}
