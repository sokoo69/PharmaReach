import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { AuditLogView } from "@/modules/audit/components/audit-log-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auditPage"))("title") };
}

export default async function AuditPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.audit.read)) return <Forbidden />;
  return <AuditLogView />;
}
