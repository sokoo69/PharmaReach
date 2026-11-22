"use client";

import { useTranslations } from "next-intl";
import { SYSTEM_ROLE_KEYS, type SystemRoleKey } from "@/lib/permissions";

/** System roles are shown in the current language; custom roles by their stored name. */
export function useRoleName() {
  const t = useTranslations("roles");
  return (role: { key: string | null; name: string }) =>
    role.key && (SYSTEM_ROLE_KEYS as string[]).includes(role.key)
      ? t(role.key as SystemRoleKey)
      : role.name;
}
