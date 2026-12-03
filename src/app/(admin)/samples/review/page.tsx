import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { SampleReviewView } from "@/modules/samples/components/sample-review-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("sampleReview"))("title") };
}

/** Managers: sample misuse alerts and monthly counts to approve. */
export default async function SampleReviewPage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.sample.reconcile)) return <Forbidden />;
  return <SampleReviewView />;
}
