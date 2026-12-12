import { Forbidden } from "@/components/layout/forbidden";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can } from "@/lib/rbac";

/** Distributor portal: its own small menu, nothing of the company's screens. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { user } = await requireSession();
  const allowed = !!user.tenantId && can(user, PERMS.distributor.portal);
  return (
    <div className="flex min-h-dvh bg-slate-50">
      <Sidebar nav="portal" permissions={user.permissions} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          userLabel={user.name ?? user.email}
          bell={allowed && can(user, PERMS.notification.read) ? "portal" : null}
        />
        <main className="flex-1 p-4 md:p-6">{allowed ? children : <Forbidden />}</main>
      </div>
    </div>
  );
}
