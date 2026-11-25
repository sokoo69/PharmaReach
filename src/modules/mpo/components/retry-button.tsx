"use client";

import { RotateCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function RetryButton() {
  const t = useTranslations("mpo");
  return (
    <Button variant="secondary" size="lg" onClick={() => window.location.reload()}>
      <RotateCw className="size-4" aria-hidden />
      {t("retry")}
    </Button>
  );
}
