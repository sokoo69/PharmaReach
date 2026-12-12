/**
 * Locales are BCP 47 tags that Intl, ICU messages and dates all understand, so one value decides
 * the language, the numerals (Bangla ০-৯ or 0-9) and the formats. English is "en-IN": day before
 * month and lakh / crore grouping, as used in Bangladesh.
 */
export const LOCALES = ["bn", "bn-u-nu-latn", "en-IN"] as const;
export type Locale = (typeof LOCALES)[number];

export const LANGUAGES = ["bn", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

export const DEFAULT_LOCALE: Locale = "bn";
export const LOCALE_COOKIE = "NEXT_LOCALE";

/** From a cookie, a user row or a queued job; also reads "en", stored before "en-IN". */
export function toLocale(value: unknown): Locale {
  if (value === "en") return "en-IN";
  return LOCALES.find((l) => l === value) ?? DEFAULT_LOCALE;
}

export const languageOf = (locale: Locale): Language => (locale === "en-IN" ? "en" : "bn");
