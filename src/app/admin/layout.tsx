import { cookies } from "next/headers";
import { AdminShell } from "@/components/layout/admin-shell";
import { requireStaff } from "@/lib/auth/session";
import { SIDEBAR_COOKIE } from "@/lib/navigation/constants";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Server-side gate: signed in + staff role + office MFA policy satisfied.
  const session = await requireStaff("/admin");
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "collapsed";

  return (
    <AdminShell
      user={{
        id: session.userId,
        name: session.profile.full_name,
        email: session.email,
        roles: session.roles,
        isStaff: true,
      }}
      permissions={[...session.permissions]}
      initialCollapsed={collapsed}
    >
      {children}
    </AdminShell>
  );
}
