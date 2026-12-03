import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateNotificationRuleBody } from "@/lib/lcmsNotificationInput";

export async function GET() {
  return handle(async () => {
    const session = await requireLcmsPermission("lcms-settings");
    try {
      const rows = await cx().query(api.lcmsNotifications.listRules, {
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
    const session = await requireLcmsPermission("lcms-settings");
    const body = await readJson<Record<string, unknown>>(req);
    validateNotificationRuleBody(body);
    try {
      const id = await cx().mutation(api.lcmsNotifications.saveRule, {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        ...(body.id ? { id: body.id as never } : {}),
      } as never);
      await recordAudit(session, {
        action: body.id ? "lcms.notification_rule.update" : "lcms.notification_rule.create",
        module: "lcms",
        summary: body.id ? "Updated LCMS notification rule" : "Created LCMS notification rule",
        targetType: "lcms.notification_rule",
        targetId: String(id),
      });
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
