import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { CountScreen } from "@/modules/samples/components/count-screen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("sampleCount"))("title") };
}

/** The MPO's monthly physical count of samples in hand. */
export default async function SampleCountPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("sampleCount")]);
  if (!can(user, PERMS.sample.issue)) return <Forbidden />;
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
      <CountScreen />
    </div>
  );
}
