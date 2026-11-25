import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DoctorSearch } from "@/modules/mpo/components/doctor-search";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("mpo.tabs"))("visit") };
}

/** Visit tab. GPS check-in (DCR) arrives with the DCR feature; for now: offline doctor lookup. */
export default async function MpoVisitPage() {
  const t = await getTranslations("mpo");
  return (
    <div className="flex flex-col gap-4">
      <p className="rounded-lg bg-slate-100 px-3 py-2 text-sm text-slate-700">{t("visitSoon")}</p>
      <DoctorSearch />
    </div>
  );
}
