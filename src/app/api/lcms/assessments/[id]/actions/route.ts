import { NextRequest } from "next/server";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";

export async function POST(
  _req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const { id } = await ctx.params;
    try {
      const result = await cx().mutation(api.lcmsAssessments.createActionsFromAssessment, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: id as never,
      });
      await recordAudit(session, {
        action: "lcms.assessment.actions",
        module: "lcms",
        summary: "Created corrective actions from self-assessment",
        targetType: "lcms.assessment",
        targetId: id,
      });
      return ok(result);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
