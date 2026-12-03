import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { queryNumber } from "@/lib/lcmsQuery";

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-settings");
    const limit = queryNumber(new URL(req.url).searchParams, "limit", 1, 100);
    try {
      const data = await cx().query(api.lcmsNotifications.listDeliveryLog, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        ...(limit ? { limit } : {}),
      });
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
