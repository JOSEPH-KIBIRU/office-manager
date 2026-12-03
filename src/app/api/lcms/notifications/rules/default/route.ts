import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";

export async function POST() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-settings");
    try {
      const id = await cx().mutation(api.lcmsNotifications.ensureDefaultRules, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      });
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
