"use client";

import { useTranslations } from "next-intl";

/** Known actions/entities are translated; unknown ones fall back to the raw value. */
export function useAuditLabels() {
  const t = useTranslations("auditPage");
  return {
    action: (action: string) => {
      const key = `actions.${action.replace(/\./g, "_")}`;
      return t.has(key as "actions.role_create") ? t(key as "actions.role_create") : action;
    },
    entity: (entity: string) => {
      const key = `entities.${entity}`;
      return t.has(key as "entities.User") ? t(key as "entities.User") : entity;
    },
  };
}
