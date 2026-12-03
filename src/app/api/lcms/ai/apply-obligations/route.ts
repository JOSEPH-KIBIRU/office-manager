import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateApplyObligationsBody } from "@/lib/lcmsAiInput";

export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    const body = await readJson<Record<string, unknown>>(req);
    validateApplyObligationsBody(body);
    try {
      const extraction = (await cx().query(api.lcmsAi.getExtraction, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: body.extractionId as never,
      })) as any;
      if (!extraction || extraction.kind !== "obligations") {
        throw new HttpError(400, "This AI extraction is not an obligations import.");
      }
      if (extraction.status !== "pending") {
        throw new HttpError(409, "This AI extraction has already been used.");
      }
      const ids: string[] = [];
      for (const raw of body.obligations as Array<Record<string, unknown>>) {
        const id = await cx().mutation(api.lcms.createComplianceItem, {
          secret: secret(),
          orgId: session.orgId as never,
          actorId: session.id as never,
          requirement: String(raw.requirement),
          description: raw.description ? String(raw.description) : undefined,
          obligationCode: raw.obligationCode ? String(raw.obligationCode) : undefined,
          legalSource: raw.legalSource ? String(raw.legalSource) : undefined,
          jurisdiction: raw.jurisdiction ? String(raw.jurisdiction) : undefined,
          regulator: raw.regulator ? String(raw.regulator) : undefined,
          obligationType: raw.obligationType ? String(raw.obligationType) : undefined,
          applicability: raw.applicability ? String(raw.applicability) : undefined,
          scope: raw.scope ? String(raw.scope) : undefined,
          controlDescription: raw.controlDescription ? String(raw.controlDescription) : undefined,
          evidenceRequired: raw.evidenceRequired ? String(raw.evidenceRequired) : undefined,
          frequency: (raw.frequency as string) || "annual",
          likelihood: raw.likelihood == null ? undefined : Number(raw.likelihood),
          impact: raw.impact == null ? undefined : Number(raw.impact),
          sourceDocumentId: extraction.documentId ?? undefined,
          status: "not_assessed",
        } as never);
        ids.push(String(id));
      }
      await cx().mutation(api.lcmsAi.markExtractionApplied, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: body.extractionId as never,
        targetIds: ids,
      });
      await recordAudit(session, {
        action: "lcms.ai.apply_obligations",
        module: "lcms",
        summary: `Created ${ids.length} obligation(s) from AI import`,
        targetType: "lcms.compliance",
        metadata: { extractionId: body.extractionId, created: ids.length },
      });
      return ok({ created: ids.length, ids });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
