import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";
import { recordLcmsHistory } from "./lcmsHistory";

const kind = v.union(v.literal("policy"), v.literal("obligations"));

export const createExtraction = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    kind,
    inputType: v.union(v.literal("text"), v.literal("document")),
    documentId: v.optional(v.id("lcmsDocuments")),
    fileName: v.optional(v.string()),
    inputExcerpt: v.optional(v.string()),
    result: v.any(),
    model: v.optional(v.string()),
    confidence: v.optional(v.number()),
    warnings: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    if (args.documentId) {
      const doc = await ctx.db.get(args.documentId);
      if (!doc || doc.orgId !== args.orgId || doc.deletedAt) throw new Error("Document not found");
    }
    if (args.warnings.length > 20) throw new Error("Too many AI warnings");
    const warnings = args.warnings.map((warning) => warning.slice(0, 500));
    const id = await ctx.db.insert("lcmsAiExtractions", {
      orgId: args.orgId,
      kind: args.kind,
      status: "pending",
      inputType: args.inputType,
      documentId: args.documentId,
      fileName: args.fileName?.slice(0, 255),
      inputExcerpt: args.inputExcerpt?.slice(0, 1000),
      result: args.result,
      model: args.model?.slice(0, 80),
      confidence:
        args.confidence == null ? undefined : Math.max(0, Math.min(1, args.confidence)),
      warnings,
      createdBy: me._id,
      createdAt: tsNow(),
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "ai_extraction",
      id,
      "ai_extraction.created",
      me._id,
      undefined,
      { kind: args.kind, inputType: args.inputType, documentId: args.documentId ?? null }
    );
    return id;
  },
});

export const getExtraction = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAiExtractions"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("AI extraction not found");
    return row;
  },
});

export const listExtractions = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const limit = Math.min(50, Math.max(1, Math.round(args.limit ?? 12)));
    const rows = await ctx.db
      .query("lcmsAiExtractions")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit)
      .map((row) => ({
        _id: row._id,
        kind: row.kind,
        status: row.status,
        inputType: row.inputType,
        fileName: row.fileName ?? null,
        confidence: row.confidence ?? null,
        warnings: row.warnings,
        createdAt: row.createdAt,
        appliedAt: row.appliedAt ?? null,
        targetIds: row.targetIds ?? [],
      }));
  },
});

export const markExtractionApplied = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAiExtractions"),
    targetIds: v.array(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("AI extraction not found");
    if (row.status !== "pending") throw new Error("This AI extraction has already been used");
    if (args.targetIds.length > 50) throw new Error("Too many target records");
    await ctx.db.patch(args.id, {
      status: "applied",
      appliedBy: me._id,
      appliedAt: tsNow(),
      targetIds: args.targetIds.slice(0, 50),
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "ai_extraction",
      args.id,
      "ai_extraction.applied",
      me._id,
      { status: row.status },
      { status: "applied", targetIds: args.targetIds }
    );
    return true;
  },
});

export const dismissExtraction = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAiExtractions"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("AI extraction not found");
    if (row.status !== "pending") return true;
    await ctx.db.patch(args.id, { status: "dismissed" });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "ai_extraction",
      args.id,
      "ai_extraction.dismissed",
      me._id,
      { status: "pending" },
      { status: "dismissed" }
    );
    return true;
  },
});
