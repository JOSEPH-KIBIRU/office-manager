import { query, mutation } from "./_generated/server";
import { v } from "convex/values";
import { assertSecret, requireMember, requireOrg, tsNow } from "./lib";
import { recordLcmsHistory } from "./lcmsHistory";
import { activeRiskConfig, riskConfigSnapshot, scoreRiskWithConfig } from "./lcmsRisk";

const DAY = 86_400_000;

const licenceStatus = v.union(
  v.literal("active"),
  v.literal("expiring"),
  v.literal("expired"),
  v.literal("suspended"),
  v.literal("revoked")
);
const riskBand = v.union(v.literal("green"), v.literal("amber"), v.literal("red"));
const policyStatus = v.union(
  v.literal("draft"),
  v.literal("in_review"),
  v.literal("approved"),
  v.literal("published"),
  v.literal("retired")
);
const docType = v.union(
  v.literal("licence"),
  v.literal("policy"),
  v.literal("evidence"),
  v.literal("audit"),
  v.literal("other")
);
const visibility = v.union(v.literal("org"), v.literal("department"), v.literal("restricted"));
const docStatus = v.union(v.literal("draft"), v.literal("active"), v.literal("archived"));
const complianceStatus = v.union(
  v.literal("compliant"),
  v.literal("at_risk"),
  v.literal("non_compliant"),
  v.literal("not_assessed")
);
const frequency = v.union(
  v.literal("one_off"),
  v.literal("monthly"),
  v.literal("quarterly"),
  v.literal("annual"),
  v.literal("biennial"),
  v.literal("continuous")
);
const auditStatus = v.union(
  v.literal("planned"),
  v.literal("in_progress"),
  v.literal("completed"),
  v.literal("closed")
);
const findingStatus = v.union(v.literal("open"), v.literal("in_progress"), v.literal("closed"));
const actionStatus = v.union(
  v.literal("open"),
  v.literal("in_progress"),
  v.literal("completed"),
  v.literal("verified")
);
const severity = v.union(v.literal("low"), v.literal("medium"), v.literal("high"), v.literal("critical"));

async function actor(ctx: any, orgId: any, actorId: any) {
  await requireOrg(ctx, orgId);
  return requireMember(ctx, orgId, actorId);
}

async function tenantRef(ctx: any, orgId: any, id: any, label: string) {
  if (id == null) return null;
  const doc = await ctx.db.get(id);
  if (!doc || doc.orgId !== orgId) throw new Error(`${label} not found`);
  return doc;
}

async function peopleMap(ctx: any, orgId: any): Promise<Map<string, any>> {
  const rows = await ctx.db.query("lcmsPeople").withIndex("by_org", (q: any) => q.eq("orgId", orgId)).collect();
  return new Map<string, any>(rows.map((r: any) => [String(r._id), r] as [string, any]));
}

async function deptMap(ctx: any, orgId: any): Promise<Map<string, string>> {
  const rows = await ctx.db.query("departments").withIndex("by_org", (q: any) => q.eq("orgId", orgId)).collect();
  return new Map<string, string>(rows.map((r: any) => [String(r._id), r.name] as [string, string]));
}

function personName(people: Map<string, any>, id: any) {
  return id ? people.get(String(id))?.name ?? null : null;
}

function canViewDocument(doc: any, me: any, owner?: any) {
  if (me.role === "admin") return true;
  if (doc.visibility === "org") return true;
  if (doc.visibility === "department") {
    return !!doc.departmentId && doc.departmentId === me.departmentId;
  }
  if (doc.visibility === "restricted") {
    return !!owner && owner.userId === me._id;
  }
  return false;
}

/* -------------------------------------------------------------------------- */
/* Overview                                                                   */
/* -------------------------------------------------------------------------- */

export const overview = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const today = new Date().toISOString().slice(0, 10);
    const soon = new Date(Date.now() + 30 * DAY).toISOString().slice(0, 10);
    const [licences, policies, items, audits, findings, actions, logs] = await Promise.all([
      ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("auditLogs").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const live = (x: any) => !x.deletedAt;
    const lic = licences.filter(live);
    const pol = policies.filter(live);
    const it = items.filter(live);
    const aud = audits.filter(live);
    return {
      licences: {
        total: lic.length,
        expired: lic.filter((x: any) => x.expiryDate && x.expiryDate < today).length,
        expiring: lic.filter((x: any) => x.expiryDate && x.expiryDate >= today && x.expiryDate <= soon).length,
      },
      policies: {
        total: pol.length,
        dueReview: pol.filter((x: any) => x.nextReviewDate && x.nextReviewDate <= soon).length,
        draft: pol.filter((x: any) => x.status === "draft" || x.status === "in_review").length,
      },
      risks: {
        total: it.length,
        red: it.filter((x: any) => x.band === "red").length,
        amber: it.filter((x: any) => x.band === "amber").length,
        green: it.filter((x: any) => x.band === "green").length,
        nonCompliant: it.filter((x: any) => x.status === "non_compliant").length,
      },
      audits: {
        total: aud.length,
        open: aud.filter((x: any) => x.status !== "closed").length,
      },
      findings: {
        total: findings.length,
        open: findings.filter((x: any) => x.status !== "closed").length,
        overdue: findings.filter((x: any) => x.status !== "closed" && x.dueDate && x.dueDate < today).length,
      },
      actions: {
        total: actions.length,
        open: actions.filter((x: any) => x.status !== "completed" && x.status !== "verified").length,
      },
      activity: logs
        .filter((l) => l.module === "lcms")
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 8)
        .map((l) => ({
          id: l._id,
          actor: l.actorName,
          summary: l.summary,
          createdAt: l.createdAt,
        })),
    };
  },
});

/* -------------------------------------------------------------------------- */
/* Licences                                                                   */
/* -------------------------------------------------------------------------- */

export const listLicences = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, people, depts] = await Promise.all([
      ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      deptMap(ctx, args.orgId),
    ]);
    return rows
      .filter((r) => !r.deletedAt)
      .sort((a, b) => (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999"))
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        departmentName: r.departmentId ? depts.get(r.departmentId as string) ?? null : null,
      }));
  },
});

export const createLicence = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    title: v.string(),
    authority: v.optional(v.string()),
    licenceNumber: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    issueDate: v.optional(v.string()),
    expiryDate: v.optional(v.string()),
    renewalDate: v.optional(v.string()),
    status: licenceStatus,
    riskLikelihood: v.optional(v.number()),
    riskImpact: v.optional(v.number()),
    reminderDays: v.optional(v.number()),
    documentId: v.optional(v.id("lcmsDocuments")),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.title.trim()) throw new Error("Licence title is required");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.documentId, "Document");
    const config = await activeRiskConfig(ctx, args.orgId);
    const r = scoreRiskWithConfig(config, args.riskLikelihood, args.riskImpact);
    const now = tsNow();
    return ctx.db.insert("lcmsLicences", {
      orgId: args.orgId,
      title: args.title.trim(),
      authority: args.authority?.trim() || undefined,
      licenceNumber: args.licenceNumber?.trim() || undefined,
      category: args.category?.trim() || undefined,
      departmentId: args.departmentId,
      ownerPersonId: args.ownerPersonId,
      issueDate: args.issueDate || undefined,
      expiryDate: args.expiryDate || undefined,
      renewalDate: args.renewalDate || undefined,
      status: args.status,
      riskLikelihood: r.likelihood,
      riskImpact: r.impact,
      riskScore: r.score,
      riskBand: r.band,
      reminderDays: args.reminderDays ?? 30,
      documentId: args.documentId,
      notes: args.notes?.trim() || undefined,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateLicence = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsLicences"),
    title: v.optional(v.string()),
    authority: v.optional(v.string()),
    licenceNumber: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.union(v.id("departments"), v.null())),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    issueDate: v.optional(v.union(v.string(), v.null())),
    expiryDate: v.optional(v.union(v.string(), v.null())),
    renewalDate: v.optional(v.union(v.string(), v.null())),
    status: v.optional(licenceStatus),
    riskLikelihood: v.optional(v.union(v.number(), v.null())),
    riskImpact: v.optional(v.union(v.number(), v.null())),
    reminderDays: v.optional(v.number()),
    documentId: v.optional(v.union(v.id("lcmsDocuments"), v.null())),
    notes: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Licence not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.documentId, "Document");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.title !== undefined) patch.title = args.title.trim();
    if (args.authority !== undefined) patch.authority = args.authority.trim() || undefined;
    if (args.licenceNumber !== undefined) patch.licenceNumber = args.licenceNumber.trim() || undefined;
    if (args.category !== undefined) patch.category = args.category.trim() || undefined;
    if (args.departmentId !== undefined) patch.departmentId = args.departmentId ?? undefined;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.issueDate !== undefined) patch.issueDate = args.issueDate || undefined;
    if (args.expiryDate !== undefined) patch.expiryDate = args.expiryDate || undefined;
    if (args.renewalDate !== undefined) patch.renewalDate = args.renewalDate || undefined;
    if (args.status !== undefined) patch.status = args.status;
    if (args.reminderDays !== undefined) patch.reminderDays = Math.min(365, Math.max(1, args.reminderDays));
    if (args.documentId !== undefined) patch.documentId = args.documentId ?? undefined;
    if (args.notes !== undefined) patch.notes = args.notes?.trim() || undefined;
    if (args.riskLikelihood !== undefined || args.riskImpact !== undefined) {
      const config = await activeRiskConfig(ctx, args.orgId);
      const r = scoreRiskWithConfig(
        config,
        args.riskLikelihood === null ? undefined : args.riskLikelihood ?? row.riskLikelihood,
        args.riskImpact === null ? undefined : args.riskImpact ?? row.riskImpact
      );
      patch.riskLikelihood = r.likelihood;
      patch.riskImpact = r.impact;
      patch.riskScore = r.score;
      patch.riskBand = r.band;
    }
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const deleteLicence = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsLicences") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Licence not found");
    await ctx.db.patch(args.id, { deletedAt: tsNow(), updatedAt: tsNow() });
    return true;
  },
});

/* -------------------------------------------------------------------------- */
/* Policies                                                                   */
/* -------------------------------------------------------------------------- */

export const listPolicies = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, versions, people, depts] = await Promise.all([
      ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPolicyVersions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      deptMap(ctx, args.orgId),
    ]);
    const counts = new Map<string, number>();
    for (const v of versions) counts.set(v.policyId as string, (counts.get(v.policyId as string) ?? 0) + 1);
    return rows
      .filter((r) => !r.deletedAt)
      .sort((a, b) => a.title.localeCompare(b.title))
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        approverName: personName(people, r.approverPersonId),
        departmentName: r.departmentId ? depts.get(r.departmentId as string) ?? null : null,
        versionCount: counts.get(r._id as string) ?? 0,
      }));
  },
});

export const getPolicy = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsPolicies") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) return null;
    const versions = await ctx.db
      .query("lcmsPolicyVersions")
      .withIndex("by_org_policy", (q) => q.eq("orgId", args.orgId).eq("policyId", args.id))
      .collect();
    return { ...row, versions: versions.sort((a, b) => b.versionNumber - a.versionNumber) };
  },
});

export const createPolicy = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    code: v.optional(v.string()),
    title: v.string(),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    approverPersonId: v.optional(v.id("lcmsPeople")),
    status: policyStatus,
    effectiveDate: v.optional(v.string()),
    reviewDate: v.optional(v.string()),
    nextReviewDate: v.optional(v.string()),
    content: v.optional(v.string()),
    changeNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.title.trim()) throw new Error("Policy title is required");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.approverPersonId, "Approver");
    const now = tsNow();
    const id = await ctx.db.insert("lcmsPolicies", {
      orgId: args.orgId,
      code: args.code?.trim() || undefined,
      title: args.title.trim(),
      category: args.category?.trim() || undefined,
      departmentId: args.departmentId,
      ownerPersonId: args.ownerPersonId,
      approverPersonId: args.approverPersonId,
      status: args.status,
      effectiveDate: args.effectiveDate || undefined,
      reviewDate: args.reviewDate || undefined,
      nextReviewDate: args.nextReviewDate || undefined,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
    if (args.content?.trim()) {
      const versionId = await ctx.db.insert("lcmsPolicyVersions", {
        orgId: args.orgId,
        policyId: id,
        versionNumber: 1,
        content: args.content,
        changeNote: args.changeNote?.trim() || "Initial version",
        status: "draft",
        createdBy: args.actorId,
        createdAt: now,
      });
      await ctx.db.patch(id, { currentVersionNumber: 1, currentVersionId: versionId });
    }
    return id;
  },
});

export const updatePolicy = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsPolicies"),
    code: v.optional(v.string()),
    title: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.union(v.id("departments"), v.null())),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    approverPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    status: v.optional(policyStatus),
    effectiveDate: v.optional(v.union(v.string(), v.null())),
    reviewDate: v.optional(v.union(v.string(), v.null())),
    nextReviewDate: v.optional(v.union(v.string(), v.null())),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Policy not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.approverPersonId, "Approver");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    for (const key of ["code", "title", "category", "status", "effectiveDate", "reviewDate", "nextReviewDate"] as const) {
      const value = (args as any)[key];
      if (value !== undefined) patch[key] = typeof value === "string" ? value.trim() || undefined : value;
    }
    if (args.departmentId !== undefined) patch.departmentId = args.departmentId ?? undefined;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.approverPersonId !== undefined) patch.approverPersonId = args.approverPersonId ?? undefined;
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const deletePolicy = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsPolicies") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Policy not found");
    await ctx.db.patch(args.id, { deletedAt: tsNow(), updatedAt: tsNow() });
    return true;
  },
});

export const addPolicyVersion = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsPolicies"),
    content: v.string(),
    changeNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const policy = await ctx.db.get(args.id);
    if (!policy || policy.orgId !== args.orgId || policy.deletedAt) throw new Error("Policy not found");
    if (!args.content.trim()) throw new Error("Policy content is required");
    const versions = await ctx.db
      .query("lcmsPolicyVersions")
      .withIndex("by_org_policy", (q) => q.eq("orgId", args.orgId).eq("policyId", args.id))
      .collect();
    const versionNumber = versions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
    const now = tsNow();
    const versionId = await ctx.db.insert("lcmsPolicyVersions", {
      orgId: args.orgId,
      policyId: args.id,
      versionNumber,
      content: args.content,
      changeNote: args.changeNote?.trim() || undefined,
      status: "draft",
      createdBy: args.actorId,
      createdAt: now,
    });
    await ctx.db.patch(args.id, {
      currentVersionNumber: versionNumber,
      currentVersionId: versionId,
      status: policy.status === "published" ? "in_review" : policy.status,
      updatedAt: now,
    });
    return versionId;
  },
});

export const approvePolicy = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsPolicies"),
    versionId: v.id("lcmsPolicyVersions"),
    publish: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const policy = await ctx.db.get(args.id);
    if (!policy || policy.orgId !== args.orgId || policy.deletedAt) throw new Error("Policy not found");
    const version = await ctx.db.get(args.versionId);
    if (!version || version.orgId !== args.orgId || version.policyId !== args.id) throw new Error("Version not found");
    if (policy.approverPersonId) {
      const approver = await ctx.db.get(policy.approverPersonId);
      if (approver && approver.userId && approver.userId !== args.actorId) {
        throw new Error("Only the assigned approver can approve this policy");
      }
    }
    const now = tsNow();
    await ctx.db.patch(args.versionId, { status: "approved", approvedBy: args.actorId, approvedAt: now });
    const older = await ctx.db
      .query("lcmsPolicyVersions")
      .withIndex("by_org_policy", (q) => q.eq("orgId", args.orgId).eq("policyId", args.id))
      .collect();
    for (const v of older) {
      if (v._id !== args.versionId && v.status === "approved") {
        await ctx.db.patch(v._id, { status: "superseded" });
      }
    }
    await ctx.db.patch(args.id, {
      status: args.publish ? "published" : "approved",
      currentVersionId: args.versionId,
      currentVersionNumber: version.versionNumber,
      updatedAt: now,
    });
    return true;
  },
});

/* -------------------------------------------------------------------------- */
/* Documents and versions                                                     */
/* -------------------------------------------------------------------------- */

export const listDocuments = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await actor(ctx, args.orgId, args.actorId);
    const [rows, versions, files, people, depts] = await Promise.all([
      ctx.db.query("lcmsDocuments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsDocumentVersions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsDocumentFiles").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      deptMap(ctx, args.orgId),
    ]);
    const vCount = new Map<string, number>();
    for (const v of versions) vCount.set(v.documentId as string, (vCount.get(v.documentId as string) ?? 0) + 1);
    const fCount = new Map<string, number>();
    for (const f of files) fCount.set(f.documentId as string, (fCount.get(f.documentId as string) ?? 0) + 1);
    return rows
      .filter((r) => !r.deletedAt)
      .filter((r) => canViewDocument(r, me, r.ownerPersonId ? people.get(String(r.ownerPersonId)) : undefined))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        departmentName: r.departmentId ? depts.get(r.departmentId as string) ?? null : null,
        versionCount: vCount.get(r._id as string) ?? 0,
        fileCount: fCount.get(r._id as string) ?? 0,
      }));
  },
});

export const getDocument = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsDocuments") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await actor(ctx, args.orgId, args.actorId);
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.orgId !== args.orgId || doc.deletedAt) return null;
    const owner = doc.ownerPersonId ? await ctx.db.get(doc.ownerPersonId) : undefined;
    if (!canViewDocument(doc, me, owner)) return null;
    const [versions, files] = await Promise.all([
      ctx.db.query("lcmsDocumentVersions").withIndex("by_org_document", (q) => q.eq("orgId", args.orgId).eq("documentId", args.id)).collect(),
      ctx.db.query("lcmsDocumentFiles").withIndex("by_org_document", (q) => q.eq("orgId", args.orgId).eq("documentId", args.id)).collect(),
    ]);
    return {
      ...doc,
      versions: versions.sort((a, b) => b.versionNumber - a.versionNumber).map((v) => ({
        ...v,
        files: files.filter((f) => f.versionId === v._id),
      })),
    };
  },
});

export const createDocument = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    title: v.string(),
    type: docType,
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    linkedEntityType: v.optional(v.string()),
    linkedEntityId: v.optional(v.string()),
    visibility,
    status: v.optional(docStatus),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.title.trim()) throw new Error("Document title is required");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    const now = tsNow();
    return ctx.db.insert("lcmsDocuments", {
      orgId: args.orgId,
      title: args.title.trim(),
      type: args.type,
      departmentId: args.departmentId,
      ownerPersonId: args.ownerPersonId,
      linkedEntityType: args.linkedEntityType?.trim() || undefined,
      linkedEntityId: args.linkedEntityId?.trim() || undefined,
      visibility: args.visibility,
      status: args.status ?? "active",
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateDocument = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsDocuments"),
    title: v.optional(v.string()),
    departmentId: v.optional(v.union(v.id("departments"), v.null())),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    visibility: v.optional(visibility),
    status: v.optional(docStatus),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Document not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.title !== undefined) patch.title = args.title.trim();
    if (args.departmentId !== undefined) patch.departmentId = args.departmentId ?? undefined;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.visibility !== undefined) patch.visibility = args.visibility;
    if (args.status !== undefined) patch.status = args.status;
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const deleteDocument = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsDocuments") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Document not found");
    await ctx.db.patch(args.id, { deletedAt: tsNow(), updatedAt: tsNow(), status: "archived" });
    return true;
  },
});

export const addDocumentVersion = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsDocuments"),
    changeNote: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const doc = await ctx.db.get(args.id);
    if (!doc || doc.orgId !== args.orgId || doc.deletedAt) throw new Error("Document not found");
    const versions = await ctx.db
      .query("lcmsDocumentVersions")
      .withIndex("by_org_document", (q) => q.eq("orgId", args.orgId).eq("documentId", args.id))
      .collect();
    const versionNumber = versions.reduce((m, v) => Math.max(m, v.versionNumber), 0) + 1;
    const now = tsNow();
    for (const v of versions) {
      if (v.isCurrent) await ctx.db.patch(v._id, { isCurrent: false });
    }
    const id = await ctx.db.insert("lcmsDocumentVersions", {
      orgId: args.orgId,
      documentId: args.id,
      versionNumber,
      changeNote: args.changeNote?.trim() || undefined,
      createdBy: args.actorId,
      createdAt: now,
      isCurrent: true,
    });
    await ctx.db.patch(args.id, { currentVersionId: id, updatedAt: now });
    return id;
  },
});

export const addDocumentFile = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    documentId: v.id("lcmsDocuments"),
    versionId: v.id("lcmsDocumentVersions"),
    fileKey: v.string(),
    fileName: v.string(),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
    checksum: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [doc, version, stored] = await Promise.all([
      ctx.db.get(args.documentId),
      ctx.db.get(args.versionId),
      ctx.db.query("storedFiles").withIndex("by_key", (q) => q.eq("key", args.fileKey)).first(),
    ]);
    if (!doc || doc.orgId !== args.orgId || doc.deletedAt) throw new Error("Document not found");
    if (!version || version.orgId !== args.orgId || version.documentId !== args.documentId) throw new Error("Version not found");
    if (!stored || stored.orgId !== args.orgId || stored.kind !== "lcms") {
      throw new Error("File is not an LCMS upload for this company");
    }
    if (!args.fileName.trim()) throw new Error("File name is required");
    return ctx.db.insert("lcmsDocumentFiles", {
      orgId: args.orgId,
      documentId: args.documentId,
      versionId: args.versionId,
      fileKey: args.fileKey,
      fileName: args.fileName.trim(),
      mimeType: args.mimeType,
      size: args.size,
      checksum: args.checksum,
      uploadedBy: args.actorId,
      createdAt: tsNow(),
    });
  },
});

export const deleteDocumentFile = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsDocumentFiles") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("File not found");
    await ctx.db.delete(args.id);
    return true;
  },
});

/** Document metadata for the authenticated file proxy. */
export const fileAccess = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), fileKey: v.string() },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await actor(ctx, args.orgId, args.actorId);
    const link = await ctx.db
      .query("lcmsDocumentFiles")
      .withIndex("by_org_file_key", (q) => q.eq("orgId", args.orgId).eq("fileKey", args.fileKey))
      .first();
    if (!link) return null;
    const doc = await ctx.db.get(link.documentId);
    if (!doc || doc.orgId !== args.orgId || doc.deletedAt) return null;
    if (me.role === "admin") return { document: doc, link, restricted: false };
    if (doc.visibility === "department") {
      const allowed = !!doc.departmentId && doc.departmentId === me.departmentId;
      return { document: doc, link, restricted: !allowed };
    }
    if (doc.visibility === "restricted") {
      const person = doc.ownerPersonId ? await ctx.db.get(doc.ownerPersonId) : null;
      return { document: doc, link, restricted: !person || person.userId !== me._id };
    }
    return { document: doc, link, restricted: false };
  },
});

/* -------------------------------------------------------------------------- */
/* Compliance items and risk                                                  */
/* -------------------------------------------------------------------------- */

export const listComplianceItems = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, people, depts, assessments] = await Promise.all([
      ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      deptMap(ctx, args.orgId),
      ctx.db.query("lcmsRiskAssessments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    return rows
      .filter((r) => !r.deletedAt)
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1))
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        departmentName: r.departmentId ? depts.get(r.departmentId as string) ?? null : null,
        assessmentCount: assessments.filter((a) => a.complianceItemId === r._id).length,
      }));
  },
});

export const createComplianceItem = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    requirement: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    frequency,
    dueDate: v.optional(v.string()),
    nextReviewDate: v.optional(v.string()),
    status: complianceStatus,
    likelihood: v.optional(v.number()),
    impact: v.optional(v.number()),
    obligationCode: v.optional(v.string()),
    legalSource: v.optional(v.string()),
    jurisdiction: v.optional(v.string()),
    regulator: v.optional(v.string()),
    obligationType: v.optional(v.string()),
    applicability: v.optional(v.string()),
    scope: v.optional(v.string()),
    controlDescription: v.optional(v.string()),
    evidenceRequired: v.optional(v.string()),
    sourceDocumentId: v.optional(v.id("lcmsDocuments")),
    sourceUrl: v.optional(v.string()),
    effectiveDate: v.optional(v.string()),
    lastReviewedAt: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.requirement.trim()) throw new Error("Compliance requirement is required");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.sourceDocumentId, "Source document");
    const config = await activeRiskConfig(ctx, args.orgId);
    const r = scoreRiskWithConfig(config, args.likelihood, args.impact);
    const now = tsNow();
    const id = await ctx.db.insert("lcmsComplianceItems", {
      orgId: args.orgId,
      requirement: args.requirement.trim(),
      description: args.description?.trim() || undefined,
      category: args.category?.trim() || undefined,
      departmentId: args.departmentId,
      ownerPersonId: args.ownerPersonId,
      frequency: args.frequency,
      dueDate: args.dueDate || undefined,
      nextReviewDate: args.nextReviewDate || undefined,
      status: args.status,
      likelihood: r.likelihood,
      impact: r.impact,
      score: r.score,
      band: r.band,
      obligationCode: args.obligationCode?.trim() || undefined,
      legalSource: args.legalSource?.trim() || undefined,
      jurisdiction: args.jurisdiction?.trim() || undefined,
      regulator: args.regulator?.trim() || undefined,
      obligationType: args.obligationType?.trim() || undefined,
      applicability: args.applicability?.trim() || undefined,
      scope: args.scope?.trim() || undefined,
      controlDescription: args.controlDescription?.trim() || undefined,
      evidenceRequired: args.evidenceRequired?.trim() || undefined,
      sourceDocumentId: args.sourceDocumentId,
      sourceUrl: args.sourceUrl?.trim() || undefined,
      effectiveDate: args.effectiveDate || undefined,
      lastReviewedAt: args.lastReviewedAt,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "obligation",
      id,
      "obligation.created",
      args.actorId,
      undefined,
      { requirement: args.requirement.trim(), obligationCode: args.obligationCode ?? null }
    );
    return id;
  },
});

export const updateComplianceItem = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsComplianceItems"),
    requirement: v.optional(v.string()),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.union(v.id("departments"), v.null())),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    frequency: v.optional(frequency),
    dueDate: v.optional(v.union(v.string(), v.null())),
    nextReviewDate: v.optional(v.union(v.string(), v.null())),
    status: v.optional(complianceStatus),
    likelihood: v.optional(v.union(v.number(), v.null())),
    impact: v.optional(v.union(v.number(), v.null())),
    obligationCode: v.optional(v.union(v.string(), v.null())),
    legalSource: v.optional(v.union(v.string(), v.null())),
    jurisdiction: v.optional(v.union(v.string(), v.null())),
    regulator: v.optional(v.union(v.string(), v.null())),
    obligationType: v.optional(v.union(v.string(), v.null())),
    applicability: v.optional(v.union(v.string(), v.null())),
    scope: v.optional(v.union(v.string(), v.null())),
    controlDescription: v.optional(v.union(v.string(), v.null())),
    evidenceRequired: v.optional(v.union(v.string(), v.null())),
    sourceDocumentId: v.optional(v.union(v.id("lcmsDocuments"), v.null())),
    sourceUrl: v.optional(v.union(v.string(), v.null())),
    effectiveDate: v.optional(v.union(v.string(), v.null())),
    lastReviewedAt: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Compliance item not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.sourceDocumentId, "Source document");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.requirement !== undefined) patch.requirement = args.requirement.trim();
    if (args.description !== undefined) patch.description = args.description.trim() || undefined;
    if (args.category !== undefined) patch.category = args.category.trim() || undefined;
    if (args.departmentId !== undefined) patch.departmentId = args.departmentId ?? undefined;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.frequency !== undefined) patch.frequency = args.frequency;
    if (args.dueDate !== undefined) patch.dueDate = args.dueDate || undefined;
    if (args.nextReviewDate !== undefined) patch.nextReviewDate = args.nextReviewDate || undefined;
    if (args.status !== undefined) patch.status = args.status;
    const textFields = [
      "obligationCode",
      "legalSource",
      "jurisdiction",
      "regulator",
      "obligationType",
      "applicability",
      "scope",
      "controlDescription",
      "evidenceRequired",
      "sourceUrl",
    ] as const;
    for (const key of textFields) {
      const value = (args as any)[key];
      if (value !== undefined) patch[key] = typeof value === "string" ? value.trim() || undefined : value;
    }
    if (args.sourceDocumentId !== undefined) patch.sourceDocumentId = args.sourceDocumentId ?? undefined;
    if (args.effectiveDate !== undefined) patch.effectiveDate = args.effectiveDate || undefined;
    if (args.lastReviewedAt !== undefined) patch.lastReviewedAt = args.lastReviewedAt ?? undefined;
    if (args.likelihood !== undefined || args.impact !== undefined) {
      const config = await activeRiskConfig(ctx, args.orgId);
      const r = scoreRiskWithConfig(
        config,
        args.likelihood === null ? undefined : args.likelihood ?? row.likelihood,
        args.impact === null ? undefined : args.impact ?? row.impact
      );
      patch.likelihood = r.likelihood;
      patch.impact = r.impact;
      patch.score = r.score;
      patch.band = r.band;
    }
    await ctx.db.patch(args.id, patch);
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "obligation",
      args.id,
      "obligation.updated",
      args.actorId,
      { requirement: row.requirement, status: row.status, score: row.score ?? null },
      patch
    );
    return true;
  },
});

export const deleteComplianceItem = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsComplianceItems") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Compliance item not found");
    await ctx.db.patch(args.id, { deletedAt: tsNow(), updatedAt: tsNow() });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "obligation",
      args.id,
      "obligation.deleted",
      args.actorId,
      { requirement: row.requirement, obligationCode: row.obligationCode ?? null },
      undefined
    );
    return true;
  },
});

export const assessRisk = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsComplianceItems"),
    likelihood: v.number(),
    impact: v.number(),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Compliance item not found");
    const config = await activeRiskConfig(ctx, args.orgId);
    const r = scoreRiskWithConfig(config, args.likelihood, args.impact);
    if (r.score == null || !r.band || r.likelihood == null || r.impact == null) {
      throw new Error("Likelihood and impact are required");
    }
    const now = tsNow();
    await ctx.db.insert("lcmsRiskAssessments", {
      orgId: args.orgId,
      complianceItemId: args.id,
      likelihood: r.likelihood,
      impact: r.impact,
      score: r.score,
      band: r.band,
      configId: config._id ? (config._id as never) : undefined,
      configSnapshot: riskConfigSnapshot(config),
      assessedBy: args.actorId,
      assessedAt: now,
      note: args.note?.trim() || undefined,
    });
    await ctx.db.patch(args.id, {
      likelihood: r.likelihood,
      impact: r.impact,
      score: r.score,
      band: r.band,
      lastAssessedAt: now,
      status: r.band === "red" ? "non_compliant" : r.band === "amber" ? "at_risk" : "compliant",
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "obligation",
      args.id,
      "obligation.assessed",
      args.actorId,
      { score: row.score ?? null, band: row.band ?? null },
      { score: r.score, band: r.band, configVersion: config.version }
    );
    return { score: r.score, band: r.band };
  },
});

/* -------------------------------------------------------------------------- */
/* Audits, findings and actions                                               */
/* -------------------------------------------------------------------------- */

export const listAudits = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, findings, actions] = await Promise.all([
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    return rows
      .filter((r) => !r.deletedAt)
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .map((r) => {
        const own = findings.filter((f) => f.auditId === r._id);
        return {
          ...r,
          findingCount: own.length,
          openFindings: own.filter((f) => f.status !== "closed").length,
          openActions: actions.filter((a) => a.findingId && own.some((f) => f._id === a.findingId) && a.status !== "completed" && a.status !== "verified").length,
        };
      });
  },
});

export const createAudit = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    title: v.string(),
    auditType: v.union(v.literal("internal"), v.literal("external"), v.literal("regulatory")),
    scope: v.optional(v.string()),
    auditorName: v.optional(v.string()),
    auditorPersonId: v.optional(v.id("lcmsPeople")),
    startDate: v.string(),
    endDate: v.optional(v.string()),
    status: auditStatus,
    overallRating: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.title.trim()) throw new Error("Audit title is required");
    await tenantRef(ctx, args.orgId, args.auditorPersonId, "Auditor");
    const now = tsNow();
    return ctx.db.insert("lcmsAudits", {
      orgId: args.orgId,
      title: args.title.trim(),
      auditType: args.auditType,
      scope: args.scope?.trim() || undefined,
      auditorName: args.auditorName?.trim() || undefined,
      auditorPersonId: args.auditorPersonId,
      startDate: args.startDate,
      endDate: args.endDate || undefined,
      status: args.status,
      overallRating: args.overallRating?.trim() || undefined,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateAudit = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAudits"),
    title: v.optional(v.string()),
    scope: v.optional(v.string()),
    auditorName: v.optional(v.string()),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.union(v.string(), v.null())),
    status: v.optional(auditStatus),
    overallRating: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId || row.deletedAt) throw new Error("Audit not found");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.title !== undefined) patch.title = args.title.trim();
    if (args.scope !== undefined) patch.scope = args.scope.trim() || undefined;
    if (args.auditorName !== undefined) patch.auditorName = args.auditorName.trim() || undefined;
    if (args.startDate !== undefined) patch.startDate = args.startDate;
    if (args.endDate !== undefined) patch.endDate = args.endDate || undefined;
    if (args.status !== undefined) patch.status = args.status;
    if (args.overallRating !== undefined) patch.overallRating = args.overallRating.trim() || undefined;
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const deleteAudit = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsAudits") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Audit not found");
    await ctx.db.patch(args.id, { deletedAt: tsNow(), updatedAt: tsNow() });
    return true;
  },
});

export const listFindings = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, people, audits] = await Promise.all([
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const auditNames = new Map(audits.map((a: any) => [a._id as string, a.title] as const));
    return rows
      .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        auditTitle: auditNames.get(r.auditId as string) ?? null,
      }));
  },
});

export const createFinding = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    auditId: v.id("lcmsAudits"),
    complianceItemId: v.optional(v.id("lcmsComplianceItems")),
    finding: v.string(),
    severity,
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    dueDate: v.optional(v.string()),
    status: findingStatus,
    evidenceDocumentId: v.optional(v.id("lcmsDocuments")),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.finding.trim()) throw new Error("Finding is required");
    await tenantRef(ctx, args.orgId, args.auditId, "Audit");
    await tenantRef(ctx, args.orgId, args.complianceItemId, "Compliance item");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.evidenceDocumentId, "Evidence document");
    const now = tsNow();
    return ctx.db.insert("lcmsFindings", {
      orgId: args.orgId,
      auditId: args.auditId,
      complianceItemId: args.complianceItemId,
      finding: args.finding.trim(),
      severity: args.severity,
      ownerPersonId: args.ownerPersonId,
      dueDate: args.dueDate || undefined,
      status: args.status,
      evidenceDocumentId: args.evidenceDocumentId,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updateFinding = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsFindings"),
    finding: v.optional(v.string()),
    severity: v.optional(severity),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    dueDate: v.optional(v.union(v.string(), v.null())),
    status: v.optional(findingStatus),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Finding not found");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.finding !== undefined) patch.finding = args.finding.trim();
    if (args.severity !== undefined) patch.severity = args.severity;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.dueDate !== undefined) patch.dueDate = args.dueDate || undefined;
    if (args.status !== undefined) {
      patch.status = args.status;
      if (args.status === "closed") patch.closedAt = tsNow();
    }
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const listActions = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, people, findings, obligations] = await Promise.all([
      ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      peopleMap(ctx, args.orgId),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const findingNames = new Map(findings.map((f: any) => [f._id as string, f.finding] as const));
    const obligationNames = new Map(obligations.map((o: any) => [o._id as string, o.requirement] as const));
    return rows
      .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
      .map((r) => ({
        ...r,
        ownerName: personName(people, r.ownerPersonId),
        findingText: r.findingId ? findingNames.get(r.findingId as string) ?? null : null,
        obligationText: r.obligationId ? obligationNames.get(r.obligationId as string) ?? null : null,
      }));
  },
});

export const createAction = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    findingId: v.optional(v.id("lcmsFindings")),
    obligationId: v.optional(v.id("lcmsComplianceItems")),
    title: v.string(),
    description: v.optional(v.string()),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    priority: v.optional(v.union(v.literal("low"), v.literal("normal"), v.literal("high"), v.literal("urgent"))),
    actionType: v.optional(v.string()),
    source: v.optional(v.string()),
    evidenceRequired: v.optional(v.boolean()),
    dueDate: v.optional(v.string()),
    status: actionStatus,
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.title.trim()) throw new Error("Action title is required");
    await tenantRef(ctx, args.orgId, args.findingId, "Finding");
    await tenantRef(ctx, args.orgId, args.obligationId, "Obligation");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    const now = tsNow();
    const id = await ctx.db.insert("lcmsActions", {
      orgId: args.orgId,
      findingId: args.findingId,
      obligationId: args.obligationId,
      title: args.title.trim(),
      description: args.description?.trim() || undefined,
      ownerPersonId: args.ownerPersonId,
      priority: args.priority,
      actionType: args.actionType?.trim() || undefined,
      source: args.source?.trim() || undefined,
      evidenceRequired: args.evidenceRequired,
      dueDate: args.dueDate || undefined,
      status: args.status,
      createdBy: args.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "action",
      id,
      "action.created",
      args.actorId,
      undefined,
      { title: args.title.trim(), obligationId: args.obligationId ?? null, priority: args.priority ?? null }
    );
    return id;
  },
});

export const updateAction = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsActions"),
    title: v.optional(v.string()),
    description: v.optional(v.string()),
    obligationId: v.optional(v.union(v.id("lcmsComplianceItems"), v.null())),
    ownerPersonId: v.optional(v.union(v.id("lcmsPeople"), v.null())),
    priority: v.optional(v.union(v.literal("low"), v.literal("normal"), v.literal("high"), v.literal("urgent"))),
    actionType: v.optional(v.string()),
    source: v.optional(v.string()),
    evidenceRequired: v.optional(v.boolean()),
    dueDate: v.optional(v.union(v.string(), v.null())),
    status: v.optional(actionStatus),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Action not found");
    await tenantRef(ctx, args.orgId, args.obligationId, "Obligation");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.title !== undefined) patch.title = args.title.trim();
    if (args.description !== undefined) patch.description = args.description.trim() || undefined;
    if (args.obligationId !== undefined) patch.obligationId = args.obligationId ?? undefined;
    if (args.ownerPersonId !== undefined) patch.ownerPersonId = args.ownerPersonId ?? undefined;
    if (args.priority !== undefined) patch.priority = args.priority;
    if (args.actionType !== undefined) patch.actionType = args.actionType.trim() || undefined;
    if (args.source !== undefined) patch.source = args.source.trim() || undefined;
    if (args.evidenceRequired !== undefined) patch.evidenceRequired = args.evidenceRequired;
    if (args.dueDate !== undefined) patch.dueDate = args.dueDate || undefined;
    if (args.status !== undefined) {
      patch.status = args.status;
      if (args.status === "completed" || args.status === "verified") patch.completedAt = tsNow();
      if (args.status === "verified") {
        patch.verifiedBy = args.actorId;
        patch.verifiedAt = tsNow();
      }
    }
    await ctx.db.patch(args.id, patch);
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "action",
      args.id,
      "action.updated",
      args.actorId,
      { status: row.status, priority: row.priority ?? null, dueDate: row.dueDate ?? null },
      patch
    );
    return true;
  },
});

/* -------------------------------------------------------------------------- */
/* People, departments and settings                                           */
/* -------------------------------------------------------------------------- */

export const listPeople = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const [rows, depts] = await Promise.all([
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      deptMap(ctx, args.orgId),
    ]);
    return rows
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((r) => ({ ...r, departmentName: r.departmentId ? depts.get(r.departmentId as string) ?? null : null }));
  },
});

export const createPerson = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    title: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    userId: v.optional(v.id("users")),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    if (!args.name.trim()) throw new Error("Name is required");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.userId, "User");
    const now = tsNow();
    return ctx.db.insert("lcmsPeople", {
      orgId: args.orgId,
      name: args.name.trim(),
      email: args.email?.toLowerCase().trim() || undefined,
      phone: args.phone?.trim() || undefined,
      title: args.title?.trim() || undefined,
      departmentId: args.departmentId,
      userId: args.userId,
      active: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updatePerson = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsPeople"),
    name: v.optional(v.string()),
    email: v.optional(v.union(v.string(), v.null())),
    phone: v.optional(v.union(v.string(), v.null())),
    title: v.optional(v.union(v.string(), v.null())),
    departmentId: v.optional(v.union(v.id("departments"), v.null())),
    userId: v.optional(v.union(v.id("users"), v.null())),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Responsible person not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.userId, "User");
    const patch: Record<string, unknown> = { updatedAt: tsNow() };
    if (args.name !== undefined) patch.name = args.name.trim();
    if (args.email !== undefined) patch.email = args.email?.toLowerCase().trim() || undefined;
    if (args.phone !== undefined) patch.phone = args.phone?.trim() || undefined;
    if (args.title !== undefined) patch.title = args.title?.trim() || undefined;
    if (args.departmentId !== undefined) patch.departmentId = args.departmentId ?? undefined;
    if (args.userId !== undefined) patch.userId = args.userId ?? undefined;
    if (args.active !== undefined) patch.active = args.active;
    await ctx.db.patch(args.id, patch);
    return true;
  },
});

export const deactivatePerson = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), id: v.id("lcmsPeople") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Responsible person not found");
    await ctx.db.patch(args.id, { active: false, updatedAt: tsNow() });
    return true;
  },
});

export const listDepartments = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const rows = await ctx.db
      .query("departments")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  },
});

export const createDepartment = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), name: v.string() },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const name = args.name.trim();
    if (!name) throw new Error("Department name is required");
    const existing = await ctx.db
      .query("departments")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    if (existing.some((d) => d.name.toLowerCase() === name.toLowerCase())) throw new Error("Department already exists");
    return ctx.db.insert("departments", { orgId: args.orgId, name, createdAt: tsNow() });
  },
});

/* -------------------------------------------------------------------------- */
/* Calendar and reminders                                                     */
/* -------------------------------------------------------------------------- */

export const calendar = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users"), from: v.string(), to: v.string() },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await actor(ctx, args.orgId, args.actorId);
    const inRange = (d?: string | null) => !!d && d >= args.from && d <= args.to;
    const [licences, policies, items, audits, findings, actions, events] = await Promise.all([
      ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsEvents").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const out: any[] = [];
    for (const l of licences.filter((x) => !x.deletedAt)) {
      const date = l.expiryDate ?? l.renewalDate;
      if (inRange(date)) out.push({ id: l._id, type: "licence", title: l.title, date, status: l.status, href: "/lcms?tab=licences" });
    }
    for (const p of policies.filter((x) => !x.deletedAt)) {
      if (inRange(p.nextReviewDate)) out.push({ id: p._id, type: "policy", title: p.title, date: p.nextReviewDate, status: p.status, href: "/lcms?tab=policies" });
    }
    for (const i of items.filter((x) => !x.deletedAt)) {
      if (inRange(i.dueDate)) out.push({ id: i._id, type: "compliance", title: i.requirement, date: i.dueDate, status: i.status, href: "/lcms?tab=risks" });
    }
    for (const a of audits.filter((x) => !x.deletedAt)) {
      if (inRange(a.startDate)) out.push({ id: a._id, type: "audit", title: a.title, date: a.startDate, status: a.status, href: "/lcms?tab=audits" });
    }
    for (const f of findings) {
      if (inRange(f.dueDate)) out.push({ id: f._id, type: "finding", title: f.finding, date: f.dueDate, status: f.status, href: "/lcms?tab=audits" });
    }
    for (const a of actions) {
      if (inRange(a.dueDate)) out.push({ id: a._id, type: "action", title: a.title, date: a.dueDate, status: a.status, href: "/lcms?tab=audits" });
    }
    for (const e of events) {
      if (inRange(e.date)) out.push({ id: e._id, type: "event", title: e.title, date: e.date, status: e.status, href: "/lcms?tab=calendar" });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  },
});

/** Cron-only: due reminders across one organisation or all organisations. */
export const dueReminders = query({
  args: { secret: v.string(), now: v.number(), orgId: v.optional(v.id("organizations")) },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const orgs = args.orgId
      ? [await ctx.db.get(args.orgId)]
      : await ctx.db.query("organizations").collect();
    const today = new Date(args.now).toISOString().slice(0, 10);
    const soon = new Date(args.now + 30 * DAY).toISOString().slice(0, 10);
    const out: any[] = [];
    for (const org of orgs) {
      if (!org || !org.active || org.deletedAt) continue;
      const sub = await ctx.db
        .query("moduleSubscriptions")
        .withIndex("by_org_module", (q) => q.eq("orgId", org._id).eq("module", "lcms"))
        .unique();
      if (!sub || sub.status === "canceled" || sub.status === "past_due") continue;
      if (sub.status === "trial" && sub.trialEndsAt != null && sub.trialEndsAt <= args.now) continue;
      if (sub.currentPeriodEnd != null && sub.currentPeriodEnd <= args.now && sub.status !== "trial") continue;
      const [licences, policies, items, findings, actions, admins] = await Promise.all([
        ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("users").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
      ]);
      const recipients = admins
        .filter((u) => u.active && u.role === "admin")
        .map((u) => ({ id: u._id, name: u.name, email: u.email, phone: u.phone ?? null }));
      const add = (entityType: string, entityId: string, kind: string, title: string, date: string) => {
        out.push({
          orgId: org._id,
          orgName: org.name,
          entityType,
          entityId,
          kind,
          title,
          date,
          dedupeKey: `${entityType}:${entityId}:${kind}:${date}`,
          recipients,
        });
      };
      for (const l of licences.filter((x) => !x.deletedAt && x.expiryDate && x.expiryDate >= today && x.expiryDate <= soon)) {
        add("licence", l._id, "expiry", l.title, l.expiryDate!);
      }
      for (const p of policies.filter((x) => !x.deletedAt && x.nextReviewDate && x.nextReviewDate >= today && x.nextReviewDate <= soon)) {
        add("policy", p._id, "review", p.title, p.nextReviewDate!);
      }
      for (const i of items.filter((x) => !x.deletedAt && x.dueDate && x.dueDate >= today && x.dueDate <= soon)) {
        add("compliance", i._id, "due", i.requirement, i.dueDate!);
      }
      for (const f of findings.filter((x) => x.status !== "closed" && x.dueDate && x.dueDate >= today && x.dueDate <= soon)) {
        add("finding", f._id, "due", f.finding, f.dueDate!);
      }
      for (const a of actions.filter((x) => x.status !== "completed" && x.status !== "verified" && x.dueDate && x.dueDate >= today && x.dueDate <= soon)) {
        add("action", a._id, "due", a.title, a.dueDate!);
      }
    }
    const logs = await ctx.db.query("lcmsReminderLog").collect();
    const sent = new Set(logs.map((l) => l.dedupeKey));
    return out.filter((r) => !sent.has(r.dedupeKey));
  },
});

export const markReminderSent = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    entityType: v.string(),
    entityId: v.string(),
    kind: v.string(),
    channel: v.union(v.literal("email"), v.literal("sms"), v.literal("in_app")),
    recipient: v.string(),
    dedupeKey: v.string(),
    status: v.union(v.literal("sent"), v.literal("failed"), v.literal("skipped")),
    error: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireOrg(ctx, args.orgId);
    await ctx.db.insert("lcmsReminderLog", {
      orgId: args.orgId,
      entityType: args.entityType,
      entityId: args.entityId,
      kind: args.kind,
      channel: args.channel,
      recipient: args.recipient,
      dedupeKey: args.dedupeKey,
      sentAt: tsNow(),
      status: args.status,
      error: args.error,
    });
    return true;
  },
});
