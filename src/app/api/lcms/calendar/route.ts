import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-calendar");
    const p = new URL(req.url).searchParams;
    const today = new Date();
    const from = p.get("from") || new Date(today.getFullYear(), today.getMonth(), 1).toISOString().slice(0, 10);
    const to =
      p.get("to") ||
      new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().slice(0, 10);
    try {
      const events = await cx().query(api.lcms.calendar, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        from,
        to,
      });
      return ok({ events, from, to });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
