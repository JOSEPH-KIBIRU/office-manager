import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateTemplateBody } from "@/lib/lcmsPhase3Input";

export async function GET() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    try {
      const rows = await cx().query(api.lcmsAssessments.listTemplates, {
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
    validateTemplateBody(body);
    try {
      const id = await cx().mutation(api.lcmsAssessments.createTemplate, {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      } as never);
      await recordAudit(session, {
        action: "lcms.assessment_template.create",
        module: "lcms",
        summary: "Created self-assessment template",
        targetType: "lcms.assessment_template",
        targetId: String(id),
      });
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
