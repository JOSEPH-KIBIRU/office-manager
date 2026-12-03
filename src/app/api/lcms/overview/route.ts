import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";

export async function GET() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms");
    try {
      const data = await cx().query(api.lcms.overview, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      });
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
