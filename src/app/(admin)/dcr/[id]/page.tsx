import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { DcrDetailView } from "@/modules/dcr/components/dcr-detail-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("dcrList"))("detailTitle") };
}

export default async function DcrDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.dcr.read)) return <Forbidden />;
  return <DcrDetailView id={id} canReview={can(user, PERMS.dcr.review)} />;
}
