"use client";

import { useTranslations } from "next-intl";
import type { ApiQueryError } from "./api";

export function isApiQueryError(value: unknown): value is ApiQueryError {
  return (
    typeof value === "object" &&
    value !== null &&
    "data" in value &&
    typeof (value as ApiQueryError).data?.code === "string"
  );
}

const KNOWN = new Set([
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION",
  "CONFLICT",
  "RATE_LIMITED",
  "INTERNAL",
]);
type KnownCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL";

/** Translated message for an RTK Query error (falls back to INTERNAL). */
export function useApiErrorMessage() {
  const t = useTranslations("apiErrors");
  return (error: unknown): string | null => {
    if (!error) return null;
    const code = isApiQueryError(error) ? error.data.code : "INTERNAL";
    return t((KNOWN.has(code) ? code : "INTERNAL") as KnownCode);
  };
}

/** The service's `details.reason` of an API error, if any (for reason-specific messages). */
export function apiErrorReason(error: unknown): string | undefined {
  return isApiQueryError(error)
    ? (error.data as { details?: { reason?: string } }).details?.reason
    : undefined;
}
