import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { SyncScreen } from "@/modules/mpo/components/sync-screen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("sync"))("title") };
}

/** Writes waiting to sync and the ones the server refused (conflict list). */
export default async function SyncPage() {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("sync")]);
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-xl font-semibold text-slate-900">{t("title")}</h1>
      <SyncScreen userId={user.id} />
    </div>
  );
}
