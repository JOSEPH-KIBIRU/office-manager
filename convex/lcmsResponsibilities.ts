import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { assertSecret, requireMember, tsNow } from "./lib";
import { requireLcmsEntity, recordLcmsHistory } from "./lcmsHistory";

const role = v.union(
  v.literal("owner"),
  v.literal("approver"),
  v.literal("reviewer"),
  v.literal("evidence_custodian")
);

export const listResponsibilities = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    entityType: v.optional(v.string()),
    entityId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const rows =
      args.entityType && args.entityId
        ? await ctx.db
            .query("lcmsResponsibilities")
            .withIndex("by_org_entity", (q) =>
              q.eq("orgId", args.orgId).eq("entityType", args.entityType!).eq("entityId", args.entityId!)
            )
            .collect()
        : await ctx.db
            .query("lcmsResponsibilities")
            .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
            .collect();
    const [people, depts] = await Promise.all([
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("departments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const personMap = new Map(people.map((p) => [p._id as string, p] as const));
    const deptMap = new Map(depts.map((d) => [d._id as string, d.name] as const));
    return rows
      .filter((r) => r.active)
      .sort((a, b) => b.assignedAt - a.assignedAt)
      .map((r) => ({
        ...r,
        personName: r.personId ? personMap.get(r.personId as string)?.name ?? null : null,
        departmentName: r.departmentId ? deptMap.get(r.departmentId as string) ?? null : null,
      }));
  },
});

export const assignResponsibility = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    entityType: v.string(),
    entityId: v.string(),
    personId: v.optional(v.id("lcmsPeople")),
    departmentId: v.optional(v.id("departments")),
    role,
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    await requireLcmsEntity(ctx, args.orgId, args.entityType, args.entityId);
    if (!args.personId && !args.departmentId) {
      throw new Error("Choose a person or department");
    }
    if (args.personId) {
      const person = await ctx.db.get(args.personId);
      if (!person || person.orgId !== args.orgId) throw new Error("Responsible person not found");
    }
    if (args.departmentId) {
      const dept = await ctx.db.get(args.departmentId);
      if (!dept || dept.orgId !== args.orgId) throw new Error("Department not found");
    }
    const existing = await ctx.db
      .query("lcmsResponsibilities")
      .withIndex("by_org_entity", (q) =>
        q.eq("orgId", args.orgId).eq("entityType", args.entityType).eq("entityId", args.entityId)
      )
      .collect();
    const duplicate = existing.find(
      (r) =>
        r.active &&
        r.role === args.role &&
        (r.personId ?? null) === (args.personId ?? null) &&
        (r.departmentId ?? null) === (args.departmentId ?? null)
    );
    if (duplicate) return duplicate._id;
    const id = await ctx.db.insert("lcmsResponsibilities", {
      orgId: args.orgId,
      entityType: args.entityType,
      entityId: args.entityId,
      personId: args.personId,
      departmentId: args.departmentId,
      role: args.role,
      assignedBy: me._id,
      assignedAt: tsNow(),
      active: true,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      args.entityType,
      args.entityId,
      "responsibility.assigned",
      me._id,
      undefined,
      { responsibilityId: id, personId: args.personId, departmentId: args.departmentId, role: args.role }
    );
    return id;
  },
});

export const removeResponsibility = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsResponsibilities"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Responsibility not found");
    await ctx.db.patch(args.id, { active: false });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      row.entityType,
      row.entityId,
      "responsibility.removed",
      me._id,
      { personId: row.personId, departmentId: row.departmentId, role: row.role },
      undefined
    );
    return true;
  },
});
