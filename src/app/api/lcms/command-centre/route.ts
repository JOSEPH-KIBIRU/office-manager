import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { queryBand, queryDate, queryNumber, queryString } from "@/lib/lcmsQuery";

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms");
    const params = new URL(req.url).searchParams;
    const from = queryDate(params, "from");
    const to = queryDate(params, "to");
    const departmentId = queryString(params, "departmentId", 128);
    const ownerPersonId = queryString(params, "ownerPersonId", 128);
    const band = queryBand(params);
    const obligationStatus = queryString(params, "obligationStatus", 40);
    const trendMonths = queryNumber(params, "trendMonths", 3, 12);
    try {
      const data = await cx().query(api.lcmsCommandCentre.commandCentre, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
        ...(departmentId ? { departmentId: departmentId as never } : {}),
        ...(ownerPersonId ? { ownerPersonId: ownerPersonId as never } : {}),
        ...(band ? { band } : {}),
        ...(obligationStatus ? { obligationStatus } : {}),
        ...(trendMonths ? { trendMonths } : {}),
      } as never);
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
