import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateAssessmentBody } from "@/lib/lcmsPhase3Input";

export async function GET() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    try {
      const rows = await cx().query(api.lcmsAssessments.listAssessments, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      });
      return ok({ rows });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const body = await readJson<Record<string, unknown>>(req);
    validateAssessmentBody(body);
    try {
      const id = await cx().mutation(api.lcmsAssessments.createAssessment, {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      } as never);
      await recordAudit(session, {
        action: "lcms.assessment.create",
        module: "lcms",
        summary: "Created compliance self-assessment",
        targetType: "lcms.assessment",
        targetId: String(id),
      });
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
