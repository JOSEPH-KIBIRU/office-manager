import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { queryString } from "@/lib/lcmsQuery";

export async function GET(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const complianceItemId = queryString(new URL(req.url).searchParams, "complianceItemId", 128);
    try {
      const rows = await cx().query(api.lcmsRisk.listRiskAssessments, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        ...(complianceItemId ? { complianceItemId: complianceItemId as never } : {}),
      } as never);
      return ok({ rows });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
