import { requireAuthenticatedUser } from "@/lib/auth";
import { getValidatedSessionUser } from "@/lib/sessionValidation";
import { subscriptionBlocked } from "@/lib/subscription";
import { handle, ok } from "@/lib/api";
import { getEffectivePermissions } from "@/lib/permissionGuard";

/**
 * GET /api/permissions/mine - the effective module list for the signed-in user.
 * Used by the sidebar to render only the modules the current role may access.
 */
export async function GET() {
  return handle(async () => {
    const session = await requireAuthenticatedUser();
    if (session.role === "super_admin") return ok({ modules: [] });
    let modules = await getEffectivePermissions(session.orgId, session.role);
    const user = await getValidatedSessionUser(session);
    if (user && subscriptionBlocked(user.subscription)) {
      // Core access is paused, but an independently subscribed LCMS tenant
      // must still see its compliance workspace.
      modules = modules.filter((m) => m.startsWith("lcms"));
    }
    return ok({ modules });
  });
}
