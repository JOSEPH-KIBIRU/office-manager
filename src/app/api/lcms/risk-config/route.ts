import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateRiskConfigBody } from "@/lib/lcmsPhase3Input";

export async function GET() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-risk");
    try {
      const data = await cx().query(api.lcmsRisk.getRiskConfig, {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      });
      return ok(data);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-approve");
    const body = await readJson<Record<string, unknown>>(req);
    validateRiskConfigBody(body);
    try {
      const id = await cx().mutation(api.lcmsRisk.saveRiskConfig, {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        ...(body.id ? { id: body.id as never } : {}),
      } as never);
      await recordAudit(session, {
        action: "lcms.risk_config.save",
        module: "lcms",
        summary: body.id ? "Updated risk configuration" : "Created risk configuration",
        targetType: "lcms.risk_config",
        targetId: String(id),
      });
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
