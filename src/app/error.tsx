"use client";

import { TriangleAlert } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

/** Any page that fails to render. The server already recorded it (src/instrumentation.ts). */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations("common");
  return (
    <main
      role="alert"
      className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-slate-50 p-6 text-center"
    >
      <TriangleAlert className="size-10 text-amber-500" aria-hidden />
      <h1 className="text-xl font-semibold text-slate-900">{t("errorTitle")}</h1>
      <p className="max-w-sm text-sm text-slate-600">{t("errorBody")}</p>
      <Button onClick={retry}>{t("retry")}</Button>
    </main>
  );
}
