import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getValidatedSessionUser } from "@/lib/sessionValidation";
import { getEffectivePermissions } from "@/lib/permissionGuard";

/**
 * A tenant whose only product is LCMS should land in the compliance workspace.
 * Core Office Manager tenants keep the existing /dashboard behaviour.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await getValidatedSessionUser(session);
  if (!user) redirect("/login");
  const modules = await getEffectivePermissions(user.orgId, user.role);
  if (!modules.includes("dashboard") && modules.includes("lcms")) redirect("/lcms");
  return <>{children}</>;
}
