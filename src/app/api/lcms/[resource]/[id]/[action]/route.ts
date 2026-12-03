import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateLcmsBody } from "@/lib/lcmsInput";

/**
 * POST /api/lcms/<resource>/<id>/<action>
 * Supported:
 *   policies/{id}/versions
 *   policies/{id}/approve
 *   documents/{id}/versions
 *   documents/{id}/files
 *   compliance/{id}/assess
 */
export async function POST(
  req: NextRequest,
  ctx: { params: Promise<{ resource: string; id: string; action: string }> }
) {
  return handle(async () => {
    const { resource, id, action } = await ctx.params;
    const body = await readJson<Record<string, unknown>>(req);
    validateLcmsBody(resource, body);

    let moduleKey = "";
    let fn = "";
    if (resource === "policies" && action === "versions") {
      moduleKey = "lcms-policies";
      fn = "addPolicyVersion";
    } else if (resource === "policies" && action === "approve") {
      moduleKey = "lcms-approve";
      fn = "approvePolicy";
    } else if (resource === "documents" && action === "versions") {
      moduleKey = "lcms-documents";
      fn = "addDocumentVersion";
    } else if (resource === "documents" && action === "files") {
      moduleKey = "lcms-documents";
      fn = "addDocumentFile";
    } else if (resource === "compliance" && action === "assess") {
      moduleKey = "lcms-risk";
      fn = "assessRisk";
    } else {
      throw new HttpError(404, "Unknown LCMS action");
    }

    const session = await requireLcmsPermission(moduleKey);
    try {
      const args: Record<string, unknown> = {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      };
      if (fn === "addDocumentFile") args.documentId = id;
      else args.id = id;
      const result = await cx().mutation((api.lcms as any)[fn], args as never);
      await recordAudit(session, {
        action: `lcms.${resource}.${action}`,
        module: "lcms",
        summary: `${action} on ${resource}`,
        targetType: `lcms.${resource}`,
        targetId: id,
      });
      return ok({ result });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
