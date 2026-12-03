import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateApplyPolicyBody } from "@/lib/lcmsAiInput";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-policies");
    const body = await readJson<Record<string, unknown>>(req);
    validateApplyPolicyBody(body);
    try {
      const extraction = (await cx().query(api.lcmsAi.getExtraction, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: body.extractionId as never,
      })) as any;
      if (!extraction || extraction.kind !== "policy") {
        throw new HttpError(400, "This AI extraction is not a policy import.");
      }
      if (extraction.status !== "pending") {
        throw new HttpError(409, "This AI extraction has already been used.");
      }
      const policyId = await cx().mutation(api.lcms.createPolicy, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        title: String(body.title),
        code: body.code ? String(body.code) : undefined,
        category: body.category ? String(body.category) : undefined,
        status: "draft",
        effectiveDate: body.effectiveDate ? String(body.effectiveDate) : undefined,
        nextReviewDate: body.nextReviewDate ? String(body.nextReviewDate) : undefined,
        content: String(body.content),
        changeNote: extraction.fileName
          ? `AI import from ${extraction.fileName}`
          : "AI import from pasted text",
      });
      await cx().mutation(api.lcmsAi.markExtractionApplied, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: body.extractionId as never,
        targetIds: [String(policyId)],
      });
      await recordAudit(session, {
        action: "lcms.ai.apply_policy",
        module: "lcms",
        summary: `Created policy "${String(body.title)}" from AI import`,
        targetType: "lcms.policy",
        targetId: String(policyId),
        metadata: { extractionId: body.extractionId },
      });
      return ok({ id: policyId });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
