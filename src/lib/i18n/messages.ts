import bn from "./messages/bn.json";
import en from "./messages/en.json";
import type { Locale } from "./config";

/** en is the source of truth for keys; bn must have every key (checked at typecheck). */
export type Messages = typeof en;

export const messages: Record<Locale, Messages> = {
  en,
  bn: bn satisfies Messages,
};
