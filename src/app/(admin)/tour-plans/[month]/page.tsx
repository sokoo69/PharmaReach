import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { TourPlanEditor } from "@/modules/tour-plans/components/tour-plan-editor";
import { monthSchema } from "@/modules/tour-plans/schema";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("tourPlans"))("title") };
}

export default async function TourPlanMonthPage({
  params,
}: {
  params: Promise<{ month: string }>;
}) {
  const [{ user }, { month }] = await Promise.all([requireSession(), params]);
  if (!can(user, PERMS.tourplan.create)) return <Forbidden />;
  if (!monthSchema.safeParse(month).success) notFound();
  return <TourPlanEditor month={month} />;
}
