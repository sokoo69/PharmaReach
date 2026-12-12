import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { runWithTenant } from "@/lib/tenant-context";
import { StubPay } from "@/modules/billing/components/stub-pay";
import { pendingPayment } from "@/modules/billing/service";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("billing"))("stubTitle") };
}

/** Stand-in for the gateway's own page; 404 when payments are not simulated. */
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ reference?: string | string[] }>;
}) {
  const [{ user }, { reference }] = await Promise.all([requireSession(), searchParams]);
  if (!user.tenantId || !can(user, PERMS.billing.manage)) return <Forbidden />;
  if (typeof reference !== "string") notFound();
  const payment = await runWithTenant(user.tenantId, () => pendingPayment(reference));
  if (!payment) notFound();
  return <StubPay reference={reference} {...payment} />;
}
