import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { NotificationsView } from "@/modules/notifications/components/notifications-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("notifications"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.notification.read)) return <Forbidden />;
  return <NotificationsView app="web" />;
}
