import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { PlanReview } from "@/modules/tour-plans/components/plan-review";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tourPlans"))("title") };
}

export default async function PlanReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const [{ user }, { id }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.tourplan.read)) return <Forbidden />;
  return <PlanReview id={id} />;
}
