import { HttpError } from "@/lib/auth";
import { handle, ok } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { allowDistributed } from "@/lib/distributedRateLimit";
import { rateLimit } from "@/lib/rateLimit";
import { generateComplianceBrief, lcmsAiEnabled, lcmsAiModel } from "@/lib/lcmsAi";
import { recordAudit } from "@/lib/audit";

export const maxDuration = 60;

export async function POST() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms");
    if (!lcmsAiEnabled()) {
      throw new HttpError(503, "AI is not configured for this deployment.");
    }
    if (
      !rateLimit({
        key: `lcms-ai-brief:org:${session.orgId}:user:${session.id}`,
        limit: 10,
        windowMs: 5 * 60_000,
      })
    ) {
      throw new HttpError(429, "Too many AI requests. Please wait a few minutes and try again.");
    }
    const gate = await allowDistributed(
      `lcms-ai-brief:org:${session.orgId}:user:${session.id}`,
      10,
      5 * 60_000
    );
    if (!gate.allowed) {
      throw new HttpError(429, "Too many AI requests. Please wait a few minutes and try again.");
    }
    try {
      const data = (await cx().query(api.lcmsCommandCentre.commandCentre, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      })) as any;
      const context = {
        today: data.today,
        kpis: data.kpis,
        risk: data.risk,
        obligationsByDepartment: data.obligationsByDepartment?.slice(0, 8) ?? [],
        workload: data.workload?.slice(0, 6) ?? [],
        upcoming: data.upcoming?.slice(0, 10) ?? [],
        attention: data.attention?.slice(0, 10) ?? [],
      };
      const brief = await generateComplianceBrief(context);
      await recordAudit(session, {
        action: "lcms.ai.brief",
        module: "lcms",
        summary: "Generated AI compliance brief",
        metadata: { priorities: brief.priorities.length },
      });
      return ok({ brief, model: lcmsAiModel() });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
