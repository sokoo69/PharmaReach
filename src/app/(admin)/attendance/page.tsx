import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Forbidden } from "@/components/layout/forbidden";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";
import { AttendanceView } from "@/modules/attendance/components/attendance-view";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("attendance"))("title") };
}

export default async function Page() {
  const { user } = await requireSession();
  if (!can(user, PERMS.attendance.read)) return <Forbidden />;
  return (
    <AttendanceView
      userId={user.id}
      canLeave={can(user, PERMS.leave.read)}
      canDecide={can(user, PERMS.leave.approve)}
      canExport={can(user, PERMS.report.export)}
    />
  );
}
