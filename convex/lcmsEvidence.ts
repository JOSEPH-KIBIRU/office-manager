import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { assertSecret, requireMember, tsNow } from "./lib";
import { requireLcmsEntity, recordLcmsHistory } from "./lcmsHistory";

const status = v.union(
  v.literal("pending"),
  v.literal("accepted"),
  v.literal("rejected"),
  v.literal("expired")
);

/**
 * Evidence must respect the same document visibility rules as the document
 * register. Otherwise a user could infer the title/status of a restricted
 * document by linking or listing it as evidence.
 */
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

export const listEvidence = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    entityType: v.optional(v.string()),
    entityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const rows =
      args.entityType && args.entityId
        ? await ctx.db
            .query("lcmsEvidenceLinks")
            .withIndex("by_org_entity", (q) =>
              q.eq("orgId", args.orgId).eq("entityType", args.entityType!).eq("entityId", args.entityId!)
            )
            .collect()
        : await ctx.db
            .query("lcmsEvidenceLinks")
            .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
            .collect();
    const [docs, people] = await Promise.all([
      ctx.db.query("lcmsDocuments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const docMap = new Map(docs.map((d) => [d._id as string, d] as const));
    const personMap = new Map(people.map((p) => [p._id as string, p] as const));
    return rows
      .filter((e) => {
        const doc = docMap.get(e.documentId as string);
        if (!doc || doc.deletedAt) return false;
        const owner = doc.ownerPersonId ? personMap.get(doc.ownerPersonId as string) : undefined;
        return canViewDocument(doc, me, owner);
      })
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((e) => ({
        ...e,
        documentTitle: docMap.get(e.documentId as string)?.title ?? null,
        documentStatus: docMap.get(e.documentId as string)?.status ?? null,
      }));
  },
});

export const createEvidence = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    documentId: v.id("lcmsDocuments"),
    entityType: v.string(),
    entityId: v.string(),
    evidenceType: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const doc = await ctx.db.get(args.documentId);
    if (!doc || doc.orgId !== args.orgId || doc.deletedAt) throw new Error("Document not found");
    const owner = doc.ownerPersonId ? await ctx.db.get(doc.ownerPersonId) : undefined;
    if (!canViewDocument(doc, me, owner)) throw new Error("Document not found");
    await requireLcmsEntity(ctx, args.orgId, args.entityType, args.entityId);
    const id = await ctx.db.insert("lcmsEvidenceLinks", {
      orgId: args.orgId,
      documentId: args.documentId,
      entityType: args.entityType,
      entityId: args.entityId,
      evidenceType: args.evidenceType?.trim() || undefined,
      status: "pending",
      linkedBy: me._id,
      notes: args.notes?.trim() || undefined,
      createdAt: tsNow(),
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      args.entityType,
      args.entityId,
      "evidence.linked",
      me._id,
      undefined,
      { evidenceId: id, documentId: args.documentId }
    );
    return id;
  },
});

export const updateEvidence = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsEvidenceLinks"),
    status: v.optional(status),
    evidenceType: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Evidence link not found");
    const patch: Record<string, unknown> = {};
    if (args.status !== undefined) {
      patch.status = args.status;
      if (args.status === "accepted" || args.status === "rejected") {
        patch.reviewedBy = me._id;
        patch.reviewedAt = tsNow();
      }
    }
    if (args.evidenceType !== undefined) patch.evidenceType = args.evidenceType.trim() || undefined;
    if (args.notes !== undefined) patch.notes = args.notes.trim() || undefined;
    await ctx.db.patch(args.id, patch);
    await recordLcmsHistory(
      ctx,
      args.orgId,
      row.entityType,
      row.entityId,
      "evidence.updated",
      me._id,
      { status: row.status, evidenceType: row.evidenceType ?? null, notes: row.notes ?? null },
      patch
    );
    return true;
  },
});

export const deleteEvidence = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsEvidenceLinks"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Evidence link not found");
    await ctx.db.delete(args.id);
    await recordLcmsHistory(
      ctx,
      args.orgId,
      row.entityType,
      row.entityId,
      "evidence.unlinked",
      me._id,
      { evidenceId: args.id, documentId: row.documentId },
      undefined
    );
    return true;
  },
});
