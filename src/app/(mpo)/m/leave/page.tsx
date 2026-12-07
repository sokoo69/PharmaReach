import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { MyAttendance } from "@/modules/attendance/components/my-attendance";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("attendance"))("myTitle") };
}

/** MPO: own attendance and leave. */
export default async function MyLeavePage() {
  const { user } = await requireSession();
  if (!can(user, PERMS.leave.create)) return <Forbidden />;
  return <MyAttendance userId={user.id} />;
}
