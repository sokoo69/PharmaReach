import { ShieldX } from "lucide-react";
import { useTranslations } from "next-intl";

/** Shown in place of a page the user lacks permission for. */
export function Forbidden() {
  const t = useTranslations("common");
  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 bg-white p-10 text-center">
      <ShieldX className="size-8 text-slate-400" aria-hidden />
      <h1 className="text-lg font-semibold text-slate-900">{t("forbiddenTitle")}</h1>
      <p className="text-sm text-slate-600">{t("forbiddenBody")}</p>
    </div>
  );
}
