import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DevicesView } from "@/modules/devices/components/devices-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("devices"))("title") };
}

/** Field users' phones: approve new ones, lock lost ones. */
export default async function DevicesPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.user.update)) return <Forbidden />;
  return <DevicesView />;
}
