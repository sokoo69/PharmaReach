import { Forbidden } from "@/components/layout/forbidden";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { requireSession } from "@/lib/auth";

/** Platform owner panel. The proxy also blocks non super admins from /super. */
export default async function SuperLayout({ children }: { children: React.ReactNode }) {
  const session = await requireSession();

  return (
    <div className="flex min-h-dvh bg-slate-50">
      <Sidebar nav="super" permissions={[]} />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar userLabel={session.user.name ?? session.user.email} />
        <main className="flex-1 p-4 md:p-6">
          {session.user.isSuperAdmin ? children : <Forbidden />}
        </main>
      </div>
    </div>
  );
}
