import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";

export const DEFAULT_RISK_CONFIG = {
  name: "Default 5 × 5 matrix",
  active: true,
  scaleMin: 1,
  scaleMax: 5,
  likelihoodLabels: ["Rare", "Unlikely", "Possible", "Likely", "Almost certain"],
  impactLabels: ["Negligible", "Minor", "Moderate", "Major", "Severe"],
  greenMax: 7,
  amberMax: 14,
  version: 1,
};

export interface RiskConfigLike {
  _id?: string;
  name: string;
  active: boolean;
  scaleMin: number;
  scaleMax: number;
  likelihoodLabels: string[];
  impactLabels: string[];
  greenMax: number;
  amberMax: number;
  version: number;
  createdBy?: string;
  createdAt?: number;
  updatedAt?: number;
  orgId?: string;
}

export function riskConfigSnapshot(config: RiskConfigLike) {
  return {
    name: config.name,
    scaleMin: config.scaleMin,
    scaleMax: config.scaleMax,
    likelihoodLabels: config.likelihoodLabels,
    impactLabels: config.impactLabels,
    greenMax: config.greenMax,
    amberMax: config.amberMax,
    version: config.version,
  };
}

/** Normalise a stored config or fall back to the default 5 × 5 matrix. */
export function normaliseRiskConfig(config: any): RiskConfigLike {
  if (!config) return { ...DEFAULT_RISK_CONFIG };
  const scaleMin = Number(config.scaleMin ?? 1);
  const scaleMax = Number(config.scaleMax ?? 5);
  const size = Math.max(1, scaleMax - scaleMin + 1);
  const likelihoodLabels =
    Array.isArray(config.likelihoodLabels) && config.likelihoodLabels.length === size
      ? config.likelihoodLabels
      : DEFAULT_RISK_CONFIG.likelihoodLabels.slice(0, size);
  const impactLabels =
    Array.isArray(config.impactLabels) && config.impactLabels.length === size
      ? config.impactLabels
      : DEFAULT_RISK_CONFIG.impactLabels.slice(0, size);
  return {
    ...config,
    name: String(config.name ?? DEFAULT_RISK_CONFIG.name),
    active: config.active !== false,
    scaleMin,
    scaleMax,
    likelihoodLabels,
    impactLabels,
    greenMax: Number(config.greenMax ?? 7),
    amberMax: Number(config.amberMax ?? 14),
    version: Number(config.version ?? 1),
  };
}

export async function activeRiskConfig(ctx: any, orgId: any): Promise<RiskConfigLike> {
  const active = await ctx.db
    .query("lcmsRiskConfigs")
    .withIndex("by_org_active", (q: any) => q.eq("orgId", orgId).eq("active", true))
    .first();
  return normaliseRiskConfig(active);
}

export function scoreRiskWithConfig(
  config: RiskConfigLike,
  likelihood?: number | null,
  impact?: number | null
) {
  if (
    likelihood == null ||
    impact == null ||
    !Number.isFinite(likelihood) ||
    !Number.isFinite(impact)
  ) {
    return { score: undefined, band: undefined };
  }
  const min = config.scaleMin;
  const max = config.scaleMax;
  const l = Math.min(max, Math.max(min, Math.round(likelihood)));
  const i = Math.min(max, Math.max(min, Math.round(impact)));
  const score = (l - min + 1) * (i - min + 1);
  const band = score <= config.greenMax ? "green" : score <= config.amberMax ? "amber" : "red";
  return { score, band: band as "green" | "amber" | "red", likelihood: l, impact: i };
}

function validateConfig(input: {
  name: string;
  scaleMin: number;
  scaleMax: number;
  likelihoodLabels: string[];
  impactLabels: string[];
  greenMax: number;
  amberMax: number;
}) {
  const name = input.name.trim();
  if (!name) throw new Error("Risk configuration name is required");
  if (name.length > 120) throw new Error("Risk configuration name is too long");
  const min = Math.round(input.scaleMin);
  const max = Math.round(input.scaleMax);
  if (!Number.isFinite(min) || !Number.isFinite(max)) throw new Error("Risk scale is invalid");
  if (min < 0 || max > 10 || max - min + 1 < 3 || max - min + 1 > 10) {
    throw new Error("Risk scale must contain between 3 and 10 points");
  }
  const size = max - min + 1;
  if (input.likelihoodLabels.length !== size || input.impactLabels.length !== size) {
    throw new Error("Risk labels must match the number of scale points");
  }
  for (const label of [...input.likelihoodLabels, ...input.impactLabels]) {
    if (!label.trim() || label.length > 80) throw new Error("Risk labels must be 1–80 characters");
  }
  const greenMax = Math.round(input.greenMax);
  const amberMax = Math.round(input.amberMax);
  if (greenMax < 1 || amberMax <= greenMax || amberMax > size * size) {
    throw new Error("Risk thresholds must be ordered within the matrix score range");
  }
  return {
    name,
    scaleMin: min,
    scaleMax: max,
    likelihoodLabels: input.likelihoodLabels.map((label) => label.trim()),
    impactLabels: input.impactLabels.map((label) => label.trim()),
    greenMax,
    amberMax,
  };
}

export const getRiskConfig = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const configs = await ctx.db
      .query("lcmsRiskConfigs")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    const active = configs
      .filter((c) => c.active)
      .sort((a, b) => b.version - a.version)[0];
    return {
      active: normaliseRiskConfig(active),
      activeId: active?._id ?? null,
      configs: configs
        .sort((a, b) => Number(b.active) - Number(a.active) || b.version - a.version)
        .map((c) => ({
          ...c,
          name: c.name,
          active: c.active,
        })),
      default: DEFAULT_RISK_CONFIG,
    };
  },
});

export const saveRiskConfig = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.optional(v.id("lcmsRiskConfigs")),
    name: v.string(),
    scaleMin: v.number(),
    scaleMax: v.number(),
    likelihoodLabels: v.array(v.string()),
    impactLabels: v.array(v.string()),
    greenMax: v.number(),
    amberMax: v.number(),
    active: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const fields = validateConfig(args);
    const now = tsNow();
    let version = 1;
    let existing: any = null;
    if (args.id) {
      existing = await ctx.db.get(args.id);
      if (!existing || existing.orgId !== args.orgId) throw new Error("Risk configuration not found");
      version = Number(existing.version ?? 1) + 1;
    }
    const makeActive = args.active ?? existing?.active ?? true;
    if (makeActive) {
      const current = await ctx.db
        .query("lcmsRiskConfigs")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect();
      for (const config of current) {
        if (config.active && config._id !== args.id) {
          await ctx.db.patch(config._id, { active: false, updatedAt: now });
        }
      }
    }
    if (existing) {
      await ctx.db.patch(args.id!, {
        ...fields,
        active: makeActive,
        version,
        updatedAt: now,
      });
      return args.id;
    }
    return ctx.db.insert("lcmsRiskConfigs", {
      orgId: args.orgId,
      ...fields,
      active: makeActive,
      version,
      createdBy: me._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const activateRiskConfig = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsRiskConfigs"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const target = await ctx.db.get(args.id);
    if (!target || target.orgId !== args.orgId) throw new Error("Risk configuration not found");
    const now = tsNow();
    const configs = await ctx.db
      .query("lcmsRiskConfigs")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    for (const config of configs) {
      if (config._id !== args.id && config.active) {
        await ctx.db.patch(config._id, { active: false, updatedAt: now });
      }
    }
    await ctx.db.patch(args.id, { active: true, updatedAt: now });
    return true;
  },
});

export const listRiskAssessments = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    complianceItemId: v.optional(v.id("lcmsComplianceItems")),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const rows = args.complianceItemId
      ? await ctx.db
          .query("lcmsRiskAssessments")
          .withIndex("by_org_item", (q) =>
            q.eq("orgId", args.orgId).eq("complianceItemId", args.complianceItemId!)
          )
          .collect()
      : await ctx.db
          .query("lcmsRiskAssessments")
          .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
          .collect();
    const [configs, users] = await Promise.all([
      ctx.db.query("lcmsRiskConfigs").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("users").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const configMap = new Map(configs.map((c) => [c._id as string, c] as const));
    const userMap = new Map(users.map((u) => [u._id as string, u.name] as const));
    return rows
      .sort((a, b) => b.assessedAt - a.assessedAt)
      .map((r) => ({
        ...r,
        configName: r.configId ? configMap.get(r.configId as string)?.name ?? null : null,
        assessedByName: userMap.get(r.assessedBy as string) ?? null,
      }));
  },
});
