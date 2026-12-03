import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { assertSecret, tsNow } from "./lib";
import { assertSuperAdmin } from "./superadmin";
import { CORE_MODULE_KEYS, LCMS_MODULE_KEYS } from "./moduleKeys";

const LCMS = "lcms";
const STATUS = v.union(
  v.literal("trial"),
  v.literal("active"),
  v.literal("past_due"),
  v.literal("canceled")
);

/** Preserve the tenant's existing cap and add the LCMS keys. */
async function enableLcmsModules(ctx: any, org: any) {
  const current = Array.isArray(org.enabledModules) ? org.enabledModules : [...CORE_MODULE_KEYS];
  const next = Array.from(new Set([...current, ...LCMS_MODULE_KEYS]));
  if (!Array.isArray(org.enabledModules) || next.length !== org.enabledModules.length) {
    await ctx.db.patch(org._id, { enabledModules: next });
  }
  return next;
}

async function find(ctx: any, orgId: string, moduleKey = LCMS) {
  return ctx.db
    .query("moduleSubscriptions")
    .withIndex("by_org_module", (q: any) => q.eq("orgId", orgId).eq("module", moduleKey))
    .unique();
}

/** The signed-in company's LCMS subscription (server-side use). */
export const getForOrg = query({
  args: { secret: v.string(), orgId: v.id("organizations") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const org = await ctx.db.get(args.orgId);
    if (!org || !org.active || org.deletedAt) return null;
    const sub = await find(ctx, args.orgId);
    if (!sub) return null;
    return {
      module: sub.module,
      plan: sub.plan,
      status: sub.status,
      trialEndsAt: sub.trialEndsAt ?? null,
      currentPeriodEnd: sub.currentPeriodEnd ?? null,
      pastDueSince: sub.pastDueSince ?? null,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      seats: sub.seats ?? null,
    };
  },
});

/** Platform console: all LCMS subscriptions. */
export const listAll = query({
  args: { secret: v.string(), superAdminId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const subs = await ctx.db
      .query("moduleSubscriptions")
      .withIndex("by_module_status", (q: any) => q.eq("module", LCMS))
      .collect();
    const orgs = await ctx.db.query("organizations").collect();
    const names = new Map(orgs.map((o: any) => [o._id as string, o.name] as const));
    return subs
      .sort((a: any, b: any) => b.updatedAt - a.updatedAt)
      .map((s: any) => ({ ...s, orgName: names.get(s.orgId as string) ?? "Unknown" }));
  },
});

/** Platform console: create/update the LCMS subscription for a company. */
export const setForOrg = mutation({
  args: {
    secret: v.string(),
    superAdminId: v.id("users"),
    orgId: v.id("organizations"),
    plan: v.string(),
    status: STATUS,
    trialEndsAt: v.optional(v.union(v.number(), v.null())),
    currentPeriodEnd: v.optional(v.union(v.number(), v.null())),
    seats: v.optional(v.union(v.number(), v.null())),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const org = await ctx.db.get(args.orgId);
    if (!org || org.slug === "__platform") throw new Error("Company not found");
    const now = tsNow();
    const existing = await find(ctx, args.orgId);
    const patch = {
      plan: args.plan,
      status: args.status,
      trialEndsAt: args.trialEndsAt ?? undefined,
      currentPeriodEnd: args.currentPeriodEnd ?? undefined,
      pastDueSince: args.status === "past_due" ? existing?.pastDueSince ?? now : undefined,
      cancelAtPeriodEnd: false,
      seats: args.seats ?? undefined,
      updatedAt: now,
    };
    await enableLcmsModules(ctx, org);
    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return { id: existing._id, ...patch };
    }
    const id = await ctx.db.insert("moduleSubscriptions", {
      orgId: args.orgId,
      module: LCMS,
      startedAt: now,
      ...patch,
    });
    return { id, ...patch };
  },
});

export const startTrial = mutation({
  args: {
    secret: v.string(),
    superAdminId: v.id("users"),
    orgId: v.id("organizations"),
    plan: v.string(),
    days: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const org = await ctx.db.get(args.orgId);
    if (!org || org.slug === "__platform") throw new Error("Company not found");
    const now = tsNow();
    const trialEndsAt = now + Math.min(Math.max(args.days ?? 30, 1), 365) * 86_400_000;
    await enableLcmsModules(ctx, org);
    const existing = await find(ctx, args.orgId);
    if (existing) {
      await ctx.db.patch(existing._id, {
        plan: args.plan,
        status: "trial",
        trialEndsAt,
        currentPeriodEnd: trialEndsAt,
        pastDueSince: undefined,
        cancelAtPeriodEnd: false,
        updatedAt: now,
      });
      return { orgId: args.orgId, trialEndsAt };
    }
    await ctx.db.insert("moduleSubscriptions", {
      orgId: args.orgId,
      module: LCMS,
      plan: args.plan,
      status: "trial",
      trialEndsAt,
      currentPeriodEnd: trialEndsAt,
      cancelAtPeriodEnd: false,
      startedAt: now,
      updatedAt: now,
    });
    return { orgId: args.orgId, trialEndsAt };
  },
});

export const markPaid = mutation({
  args: {
    secret: v.string(),
    superAdminId: v.id("users"),
    orgId: v.id("organizations"),
    months: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const org = await ctx.db.get(args.orgId);
    if (org) await enableLcmsModules(ctx, org);
    const sub = await find(ctx, args.orgId);
    if (!sub) throw new Error("LCMS subscription not found");
    const now = tsNow();
    const months = Math.min(Math.max(args.months ?? 1, 1), 24);
    const from = sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
    const currentPeriodEnd = new Date(from).setMonth(new Date(from).getMonth() + months);
    await ctx.db.patch(sub._id, {
      status: "active",
      trialEndsAt: undefined,
      pastDueSince: undefined,
      cancelAtPeriodEnd: false,
      currentPeriodEnd,
      updatedAt: now,
    });
    return { orgId: args.orgId, currentPeriodEnd };
  },
});

/** One-off/ops repair: ensure an LCMS subscriber has the module keys. */
export const ensureModuleAccess = mutation({
  args: {
    secret: v.string(),
    superAdminId: v.id("users"),
    orgId: v.id("organizations"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const org = await ctx.db.get(args.orgId);
    if (!org) throw new Error("Company not found");
    const enabledModules = await enableLcmsModules(ctx, org);
    return { orgId: args.orgId, enabledModules };
  },
});

export const cancel = mutation({
  args: { secret: v.string(), superAdminId: v.id("users"), orgId: v.id("organizations") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await assertSuperAdmin(ctx, args.superAdminId);
    const sub = await find(ctx, args.orgId);
    if (!sub) throw new Error("LCMS subscription not found");
    await ctx.db.patch(sub._id, {
      status: "canceled",
      cancelAtPeriodEnd: true,
      pastDueSince: undefined,
      updatedAt: tsNow(),
    });
    return { orgId: args.orgId };
  },
});
