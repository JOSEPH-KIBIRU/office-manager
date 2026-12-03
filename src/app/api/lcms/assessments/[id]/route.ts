import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const { id } = await ctx.params;
    try {
      const data = await cx().query(api.lcmsAssessments.getAssessment, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: id as never,
      });
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
