"use client";

import { Eye } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";
import { wipeLocalData } from "@/lib/offline/sync";
import { endImpersonationAction } from "../actions";

/** Always visible while a platform admin looks at a company. */
export function ImpersonationBanner({
  tenantName,
  expiresAt,
}: {
  tenantName: string;
  expiresAt: number;
}) {
  const t = useTranslations("impersonation");
  const format = useFormatter();
  const [pending, start] = useTransition();
  const exit = () =>
    start(async () => {
      await endImpersonationAction();
      // Nothing of the company stays in this browser; the full load also drops the query cache.
      await wipeLocalData().catch(() => undefined);
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full load on purpose
      window.location.assign("/super/tenants");
    });
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-950"
    >
      <Eye className="size-4 shrink-0" aria-hidden />
      <span className="flex-1">
        {t("banner", {
          name: tenantName,
          time: format.dateTime(new Date(expiresAt), { timeStyle: "short" }),
        })}
      </span>
      <Button size="sm" variant="secondary" loading={pending} onClick={exit}>
        {t("exit")}
      </Button>
    </div>
  );
}
