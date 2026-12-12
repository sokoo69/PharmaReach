"use client";

import { useTranslations } from "next-intl";

/**
 * Known actions, entities and fields are translated (npm run check:ui-text finds new ones without
 * a label); rows from before a rename fall back to the raw value.
 */
export function useAuditLabels() {
  const t = useTranslations("auditPage");
  const label = (key: string, raw: string) =>
    t.has(key as "entities.User") ? t(key as "entities.User") : raw;
  return {
    action: (action: string) => label(`actions.${action.replace(/\./g, "_")}`, action),
    entity: (entity: string) => label(`entities.${entity}`, entity),
    field: (field: string) => label(`fields.${field}`, field),
  };
}
