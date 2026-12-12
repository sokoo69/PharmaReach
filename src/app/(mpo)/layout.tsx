import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MpoShell } from "@/modules/mpo/components/mpo-shell";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("app");
  return {
    applicationName: t("name"),
    appleWebApp: { capable: true, title: t("name"), statusBarStyle: "black-translucent" },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

export const viewport: Viewport = {
  themeColor: "#0f766e",
  viewportFit: "cover",
};

/** Mobile-first MPO app (PWA). Pages read offline data from IndexedDB where they can. */
export default async function MpoLayout({ children }: { children: React.ReactNode }) {
  const [{ user }, t] = await Promise.all([requireSession(), getTranslations("app")]);
  // The app keeps data on the device; a support view uses the web screens only.
  if (user.impersonation) redirect("/dashboard");
  return (
    <MpoShell appName={t("name")} userId={user.id} bell={can(user, PERMS.notification.read)}>
      {children}
    </MpoShell>
  );
}
