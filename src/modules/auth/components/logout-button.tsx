"use client";

import { LogOut } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { countQueued } from "@/lib/offline/outbox";
import { clearOfflineData } from "@/lib/offline/sync";
import { logoutAction } from "../actions";

/**
 * Signs out after wiping offline data (IndexedDB + service worker caches), so the next person on
 * this device never sees the previous user's doctors, plan or cached screens. Unsynced writes are
 * only dropped after the user confirms.
 */
export function LogoutButton({
  size = "sm",
  className,
}: {
  size?: "sm" | "lg";
  className?: string;
}) {
  const t = useTranslations("auth");
  return (
    <form
      action={async () => {
        const queued = await countQueued().catch(() => 0);
        if (queued > 0 && !window.confirm(t("unsyncedConfirm", { count: queued }))) return;
        await clearOfflineData({ outbox: true }).catch(() => undefined);
        await logoutAction();
      }}
    >
      <Button
        type="submit"
        variant={size === "lg" ? "secondary" : "ghost"}
        size={size}
        className={cn(className)}
      >
        <LogOut className="size-4" aria-hidden />
        {t("logout")}
      </Button>
    </form>
  );
}
