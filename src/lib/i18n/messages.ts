import bn from "./messages/bn.json";
import en from "./messages/en.json";
import { languageOf, type Language, type Locale } from "./config";

/** en is the source of truth for keys; bn must have every key (checked at typecheck). */
export type Messages = typeof en;

export const messages: Record<Language, Messages> = {
  en,
  bn: bn satisfies Messages,
};

let bnLatin: Messages | undefined;
/** The Bangla texts for readers who chose 0-9: digits written in the texts change too. */
const withLatinDigits = (): Messages =>
  (bnLatin ??= JSON.parse(
    JSON.stringify(bn).replace(/[০-৯]/g, (d) => String(d.charCodeAt(0) - 0x09e6)),
  ) as Messages);

export const messagesFor = (locale: Locale): Messages =>
  locale === "bn-u-nu-latn" ? withLatinDigits() : messages[languageOf(locale)];
