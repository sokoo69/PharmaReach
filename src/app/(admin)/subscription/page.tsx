import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { SubscriptionView } from "@/modules/billing/components/subscription-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("billing"))("title") };
}

/** Plan, usage and invoices. The payment gateway returns here with ?payment=<reference>. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ payment?: string | string[] }>;
}) {
  const [{ user }, { payment }] = await Promise.all([requireSession(), searchParams]);
  if (!user.tenantId || !can(user, PERMS.billing.manage)) return <Forbidden />;
  return <SubscriptionView payment={typeof payment === "string" ? payment : null} />;
}
