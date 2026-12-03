import { v } from "convex/values";
import { query } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";

export const ENTITY_TABLES: Record<string, string> = {
  obligation: "lcmsComplianceItems",
  action: "lcmsActions",
  finding: "lcmsFindings",
  audit: "lcmsAudits",
  licence: "lcmsLicences",
  policy: "lcmsPolicies",
  document: "lcmsDocuments",
  event: "lcmsEvents",
  assessment: "lcmsAssessments",
  assessment_template: "lcmsAssessmentTemplates",
  ai_extraction: "lcmsAiExtractions",
  notification_rule: "lcmsNotificationRules",
};

/**
 * Resolve a polymorphic LCMS entity and prove it belongs to the organisation.
 * Used by evidence, responsibilities and history so a caller cannot attach a
 * record from another tenant.
 */
export async function requireLcmsEntity(
  ctx: any,
  orgId: any,
  entityType: string,
  entityId: string
) {
  const table = ENTITY_TABLES[entityType];
  if (!table) throw new Error("Unknown LCMS entity type");
  // A bare ctx.db.get() will happily return a record from any table, so an
  // entity typed as an "obligation" could be an ID belonging to a licence.
  // Verify the ID actually belongs to the expected table first.
  const normalizedId = ctx.db.normalizeId(table, entityId);
  if (!normalizedId) throw new Error("LCMS record not found");
  const doc = await ctx.db.get(normalizedId);
  if (!doc || doc.orgId !== orgId) throw new Error("LCMS record not found");
  if ("deletedAt" in doc && doc.deletedAt) throw new Error("LCMS record not found");
  return { table, doc };
}

export async function recordLcmsHistory(
  ctx: any,
  orgId: any,
  entityType: string,
  entityId: string,
  action: string,
  changedBy: any,
  before?: unknown,
  after?: unknown,
  metadata?: unknown
) {
  await ctx.db.insert("lcmsRecordHistory", {
    orgId,
    entityType,
    entityId,
    action,
    before,
    after,
    changedBy,
    changedAt: tsNow(),
    metadata,
  });
}

export const listHistory = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    entityType: v.optional(v.string()),
    entityId: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 300);
    let rows;
    if (args.entityType && args.entityId) {
      rows = await ctx.db
        .query("lcmsRecordHistory")
        .withIndex("by_org_entity", (q) =>
          q.eq("orgId", args.orgId).eq("entityType", args.entityType!).eq("entityId", args.entityId!)
        )
        .collect();
    } else {
      rows = await ctx.db
        .query("lcmsRecordHistory")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect();
    }
    const users = await ctx.db
      .query("users")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    const names = new Map(users.map((u) => [u._id as string, u.name] as const));
    return rows
      .filter((r) => !args.entityType || r.entityType === args.entityType)
      .sort((a, b) => b.changedAt - a.changedAt)
      .slice(0, limit)
      .map((r) => ({ ...r, changedByName: names.get(r.changedBy as string) ?? null }));
  },
});
