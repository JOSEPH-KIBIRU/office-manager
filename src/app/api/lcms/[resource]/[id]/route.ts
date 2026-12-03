import { NextRequest } from "next/server";
import { HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateLcmsBody } from "@/lib/lcmsInput";

export async function GET(
  _req: NextRequest,
  ctx: { params: Promise<{ resource: string; id: string }> }
) {
  return handle(async () => {
    const { resource, id } = await ctx.params;
    if (resource !== "policies" && resource !== "documents") {
      throw new HttpError(404, "No detail view for this LCMS resource");
    }
    const session = await requireLcmsPermission(
      resource === "policies" ? "lcms-policies" : "lcms-documents"
    );
    try {
      const row = await cx().query(
        (api.lcms as any)[resource === "policies" ? "getPolicy" : "getDocument"],
        {
          secret: secret(),
          orgId: session.orgId as never,
          actorId: session.id as never,
          id: id as never,
        } as never
      );
      return ok({ row });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

const UPDATE: Record<string, string> = {
  licences: "updateLicence",
  policies: "updatePolicy",
  documents: "updateDocument",
  compliance: "updateComplianceItem",
  audits: "updateAudit",
  findings: "updateFinding",
  actions: "updateAction",
  evidence: "updateEvidence",
  people: "updatePerson",
};

const REMOVE: Record<string, string> = {
  licences: "deleteLicence",
  policies: "deletePolicy",
  documents: "deleteDocument",
  compliance: "deleteComplianceItem",
  audits: "deleteAudit",
  evidence: "deleteEvidence",
  responsibilities: "removeResponsibility",
  people: "deactivatePerson",
};

const MODULE: Record<string, string> = {
  licences: "lcms-register",
  policies: "lcms-policies",
  documents: "lcms-documents",
  compliance: "lcms-risk",
  audits: "lcms-audits",
  findings: "lcms-audits",
  actions: "lcms-audits",
  evidence: "lcms-documents",
  responsibilities: "lcms-settings",
  people: "lcms-settings",
};

const LABELS: Record<string, string> = {
  licences: "licence",
  policies: "policy",
  documents: "document",
  compliance: "compliance item",
  audits: "audit",
  findings: "finding",
  actions: "action",
  evidence: "evidence link",
  responsibilities: "responsibility",
  people: "responsible person",
};

const SOURCE: Record<string, string> = {
  evidence: "lcmsEvidence",
  responsibilities: "lcmsResponsibilities",
};

function apiRoot(resource: string) {
  return (api as any)[SOURCE[resource] ?? "lcms"];
}

async function guard(resource: string) {
  const moduleKey = MODULE[resource];
  if (!moduleKey) throw new HttpError(404, "Unknown LCMS resource");
  return requireLcmsPermission(moduleKey);
}

export async function PATCH(
  req: NextRequest,
  ctx: { params: Promise<{ resource: string; id: string }> }
) {
  return handle(async () => {
    const { resource, id } = await ctx.params;
    const fn = UPDATE[resource];
    if (!fn) throw new HttpError(404, "This LCMS record cannot be edited");
    const session = await guard(resource);
    const body = await readJson<Record<string, unknown>>(req);
    validateLcmsBody(resource, body);
    if (
      resource === "policies" &&
      (body.status === "approved" || body.status === "published")
    ) {
      await requireLcmsPermission("lcms-approve");
    }
    try {
      await cx().mutation(apiRoot(resource)[fn], {
        ...body,
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: id as never,
      } as never);
      await recordAudit(session, {
        action: `lcms.${resource}.update`,
        module: "lcms",
        summary: `Updated ${LABELS[resource]}`,
        targetType: `lcms.${resource}`,
        targetId: id,
      });
      return ok({ ok: true });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function DELETE(
  _req: NextRequest,
  ctx: { params: Promise<{ resource: string; id: string }> }
) {
  return handle(async () => {
    const { resource, id } = await ctx.params;
    const fn = REMOVE[resource];
    if (!fn) throw new HttpError(400, "This LCMS record cannot be deleted");
    const session = await guard(resource);
    try {
      await cx().mutation(apiRoot(resource)[fn], {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
        id: id as never,
      } as never);
      await recordAudit(session, {
        action: `lcms.${resource}.delete`,
        module: "lcms",
        summary: `Removed ${LABELS[resource]}`,
        targetType: `lcms.${resource}`,
        targetId: id,
      });
      return ok({ ok: true });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
