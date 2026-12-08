import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { allowDistributed } from "@/lib/distributedRateLimit";
import { rateLimit } from "@/lib/rateLimit";
import { validateExtractBody } from "@/lib/lcmsAiInput";
import { extractObligations, extractPolicy } from "@/lib/lcmsAi";
import { readLcmsDocumentText } from "@/lib/lcmsDocumentText";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  return handle(async () => {
    const body = await readJson<Record<string, unknown>>(req);
    validateExtractBody(body);
    const kind = body.kind as "policy" | "obligations";
    const session = await requireLcmsPermission(
      kind === "policy" ? "lcms-policies" : "lcms-risk"
    );

    if (
      !rateLimit({
        key: `lcms-ai-extract:org:${session.orgId}:user:${session.id}`,
        limit: 10,
        windowMs: 5 * 60_000,
      })
    ) {
      throw new HttpError(429, "Too many AI imports. Please wait a few minutes and try again.");
    }
    const gate = await allowDistributed(
      `lcms-ai-extract:org:${session.orgId}:user:${session.id}`,
      10,
      5 * 60_000
    );
    if (!gate.allowed) {
      throw new HttpError(429, "Too many AI imports. Please wait a few minutes and try again.");
    }

    let sourceText = typeof body.text === "string" ? body.text : "";
    let fileName: string | null = null;
    let inputType: "text" | "document" = "text";
    let documentId: string | undefined;

    if (typeof body.documentId === "string" && body.documentId.trim()) {
      await requireLcmsPermission("lcms-documents");
      documentId = body.documentId.trim();
      try {
        const readable = await readLcmsDocumentText({
          orgId: session.orgId,
          actorId: session.id,
          documentId,
        });
        sourceText = readable.text;
        fileName = readable.fileName;
        inputType = "document";
      } catch (e) {
        throw new HttpError(400, e instanceof Error ? e.message : "Could not read this document");
      }
    }

    try {
      if (kind === "policy") {
        const { extraction, model } = await extractPolicy({ text: sourceText, fileName });
        const extractionId = await cx().mutation(api.lcmsAi.createExtraction, {
          secret: secret(),
          orgId: session.orgId as never,
          actorId: session.id as never,
          kind,
          inputType,
          documentId: documentId as never,
          fileName: fileName ?? undefined,
          inputExcerpt: sourceText.slice(0, 1000),
          result: extraction,
          model,
          confidence: extraction.confidence,
          warnings: extraction.warnings,
        });
        await recordAudit(session, {
          action: "lcms.ai.extract_policy",
          module: "lcms",
          summary: `AI extracted policy "${extraction.title}"`,
          metadata: { documentId: documentId ?? null, warnings: extraction.warnings.length },
        });
        return ok({ extractionId, kind, result: extraction, model });
      }

      const { obligations, warnings, model } = await extractObligations({
        text: sourceText,
        fileName,
      });
      const averageConfidence =
        obligations.length > 0
          ? obligations.reduce((sum, row) => sum + row.confidence, 0) / obligations.length
          : 0;
      const extractionId = await cx().mutation(api.lcmsAi.createExtraction, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        kind,
        inputType,
        documentId: documentId as never,
        fileName: fileName ?? undefined,
        inputExcerpt: sourceText.slice(0, 1000),
        result: { obligations },
        model,
        confidence: averageConfidence,
        warnings,
      });
      await recordAudit(session, {
        action: "lcms.ai.extract_obligations",
        module: "lcms",
        summary: `AI extracted ${obligations.length} obligation(s)`,
        metadata: { documentId: documentId ?? null, warnings: warnings.length },
      });
      return ok({ extractionId, kind, result: { obligations }, warnings, model });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
