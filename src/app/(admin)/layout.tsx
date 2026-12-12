import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <div className="flex min-h-dvh bg-slate-50">
      <Sidebar
        nav={session.user.isSuperAdmin ? "super" : "admin"}
        permissions={session.user.permissions}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          userLabel={session.user.name ?? session.user.email}
          bell={!!session.user.tenantId && can(session.user, PERMS.notification.read)}
        />
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
