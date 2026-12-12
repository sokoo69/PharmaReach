import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireSession } from "@/lib/auth";
import { PERMS } from "@/lib/permissions";
import { can, isPortalOnly } from "@/lib/rbac";
import { ImpersonationBanner } from "@/modules/impersonation/components/impersonation-banner";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();
  // Distributors only come here for /settings/security.
  const portalOnly = isPortalOnly(session.user);

  const { impersonation } = session.user;

  return (
    <div className="flex min-h-dvh bg-slate-50">
      <Sidebar
        nav={session.user.isSuperAdmin ? "super" : portalOnly ? "portal" : "admin"}
        permissions={session.user.permissions}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        {impersonation && (
          <ImpersonationBanner
            tenantName={impersonation.tenantName}
            expiresAt={impersonation.expiresAt}
          />
        )}
        <Topbar
          userLabel={session.user.name ?? session.user.email}
          bell={
            session.user.tenantId && can(session.user, PERMS.notification.read)
              ? portalOnly
                ? "portal"
                : "web"
              : null
          }
        />
        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
