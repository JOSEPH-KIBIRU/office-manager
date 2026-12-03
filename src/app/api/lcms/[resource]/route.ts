import { NextRequest } from "next/server";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { requireLcmsPermission } from "@/lib/lcmsAccess";
import { recordAudit } from "@/lib/audit";
import { validateLcmsBody } from "@/lib/lcmsInput";

const LIST: Record<string, string> = {
  licences: "listLicences",
  policies: "listPolicies",
  documents: "listDocuments",
  compliance: "listComplianceItems",
  audits: "listAudits",
  findings: "listFindings",
  actions: "listActions",
  people: "listPeople",
  departments: "listDepartments",
};

const CREATE: Record<string, string> = {
  licences: "createLicence",
  policies: "createPolicy",
  documents: "createDocument",
  compliance: "createComplianceItem",
  audits: "createAudit",
  findings: "createFinding",
  actions: "createAction",
  people: "createPerson",
  departments: "createDepartment",
};

const MODULE: Record<string, string> = {
  licences: "lcms-register",
  policies: "lcms-policies",
  documents: "lcms-documents",
  compliance: "lcms-risk",
  audits: "lcms-audits",
  findings: "lcms-audits",
  actions: "lcms-audits",
  people: "lcms-settings",
  departments: "lcms-settings",
};

// Read-only reference lists are needed by multiple LCMS areas (for example a
// licence officer choosing an owner). Mutations still require settings access.
const READ_MODULE: Record<string, string> = {
  ...MODULE,
  people: "lcms",
  departments: "lcms",
};

const LABELS: Record<string, string> = {
  licences: "licence",
  policies: "policy",
  documents: "document",
  compliance: "compliance item",
  audits: "audit",
  findings: "finding",
  actions: "action",
  people: "responsible person",
  departments: "department",
};

async function guard(resource: string, read = false) {
  const moduleKey = (read ? READ_MODULE : MODULE)[resource];
  if (!moduleKey) throw new Error("Unknown LCMS resource");
  return requireLcmsPermission(moduleKey);
}

export async function GET(_req: NextRequest, ctx: { params: Promise<{ resource: string }> }) {
  return handle(async () => {
    const { resource } = await ctx.params;
    const fn = LIST[resource];
    if (!fn) throw new Error("Unknown LCMS resource");
    const session = await guard(resource, true);
    try {
      const rows = await cx().query((api.lcms as any)[fn], {
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      } as never);
      return ok({ rows });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ resource: string }> }) {
  return handle(async () => {
    const { resource } = await ctx.params;
    const fn = CREATE[resource];
    if (!fn) throw new Error("Unknown LCMS resource");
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
      const id = await cx().mutation((api.lcms as any)[fn], {
        ...body,
        // Server-owned identity fields always win over client input.
        secret: secret(),
        orgId: session.orgId as never,
        actorId: session.id as never,
      } as never);
      if (resource !== "departments") {
        await recordAudit(session, {
          action: `lcms.${resource}.create`,
          module: "lcms",
          summary: `Created ${LABELS[resource]}`,
          targetType: `lcms.${resource}`,
          targetId: String(id),
        });
      }
      return ok({ id });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
