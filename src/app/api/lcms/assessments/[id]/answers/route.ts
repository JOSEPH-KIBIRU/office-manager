import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { validateAnswersBody } from "@/lib/lcmsPhase3Input";

export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ id: string }> }
) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const { id } = await ctx.params;
    const body = await readJson<Record<string, unknown>>(req);
    validateAnswersBody(body);
    try {
      const result = await cx().mutation(api.lcmsAssessments.saveAnswers, {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: id as never,
      } as never);
      return ok(result);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
