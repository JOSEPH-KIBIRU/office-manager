import { v } from "convex/values";
import { mutation, query, MutationCtx } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";
import { pushNotification } from "./notifications";
import { recordLcmsHistory } from "./lcmsHistory";

const DAY = 86_400_000;
const ENTITY_TYPES = [
  "all",
  "licence",
  "policy",
  "obligation",
  "action",
  "finding",
  "audit",
] as const;
const CHANNELS = ["email", "sms", "in_app"] as const;

const entityType = v.union(
  v.literal("all"),
  v.literal("licence"),
  v.literal("policy"),
  v.literal("obligation"),
  v.literal("action"),
  v.literal("finding"),
  v.literal("audit")
);
const channel = v.union(v.literal("email"), v.literal("sms"), v.literal("in_app"));

interface Recipient {
  key: string;
  userId?: string;
  name: string;
  email?: string;
  phone?: string;
}

function todayIso(now: number) {
  return new Date(now).toISOString().slice(0, 10);
}

function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
}

function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);
}

function linkFor(entityType: string) {
  if (entityType === "licence") return "/lcms?tab=licences";
  if (entityType === "policy") return "/lcms?tab=policies";
  if (entityType === "obligation") return "/lcms?tab=risks";
  return "/lcms?tab=audits";
}

function defaultRuleFields() {
  return {
    name: "Compliance deadline reminders",
    entityType: "all" as const,
    leadDays: 30,
    escalateAfterDays: 7,
    channels: ["email", "in_app"] as Array<"email" | "in_app">,
    recipientRoles: ["admin"],
    recipientPersonIds: [] as never[],
    escalationRoles: ["admin"],
    escalationPersonIds: [] as never[],
    active: true,
  };
}

async function ensureDefaultRule(ctx: MutationCtx, orgId: any) {
  const existing = await ctx.db
    .query("lcmsNotificationRules")
    .withIndex("by_org", (q) => q.eq("orgId", orgId))
    .first();
  if (existing) return existing;
  const users = await ctx.db
    .query("users")
    .withIndex("by_org", (q) => q.eq("orgId", orgId))
    .collect();
  const creator = users.find((user) => user.active && user.role === "admin") ?? users.find((user) => user.active);
  if (!creator) return null;
  const now = tsNow();
  const id = await ctx.db.insert("lcmsNotificationRules", {
    orgId,
    ...defaultRuleFields(),
    createdBy: creator._id,
    createdAt: now,
    updatedAt: now,
  });
  return ctx.db.get(id);
}

async function resolveRecipients(
  ctx: MutationCtx,
  orgId: any,
  rule: any,
  level: "reminder" | "escalation"
): Promise<Recipient[]> {
  const roles =
    level === "escalation" && rule.escalationRoles.length
      ? rule.escalationRoles
      : rule.recipientRoles;
  const personIds =
    level === "escalation" && rule.escalationPersonIds.length
      ? rule.escalationPersonIds
      : rule.recipientPersonIds;
  const [users, people] = await Promise.all([
    ctx.db.query("users").withIndex("by_org", (q) => q.eq("orgId", orgId)).collect(),
    ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", orgId)).collect(),
  ]);
  const recipients = new Map<string, Recipient>();
  for (const user of users) {
    if (!user.active || !roles.includes(user.role)) continue;
    recipients.set(`user:${user._id}`, {
      key: `user:${user._id}`,
      userId: String(user._id),
      name: user.name,
      email: user.email || undefined,
      phone: user.phone || undefined,
    });
  }
  for (const person of people) {
    if (!personIds.includes(person._id) || !person.active) continue;
    if (person.userId) {
      const key = `user:${person.userId}`;
      if (recipients.has(key)) continue;
      const user = users.find((row) => row._id === person.userId);
      recipients.set(key, {
        key,
        userId: String(person.userId),
        name: person.name || user?.name || "Responsible person",
        email: person.email || user?.email || undefined,
        phone: person.phone || user?.phone || undefined,
      });
    } else {
      recipients.set(`person:${person._id}`, {
        key: `person:${person._id}`,
        name: person.name,
        email: person.email || undefined,
        phone: person.phone || undefined,
      });
    }
  }
  return Array.from(recipients.values());
}

export const listRules = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const rows = await ctx.db
      .query("lcmsNotificationRules")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    return rows.sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name));
  },
});

export const ensureDefaultRules = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const existing = await ctx.db
      .query("lcmsNotificationRules")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .first();
    if (existing) return existing._id;
    const rule = await ensureDefaultRule(ctx, args.orgId);
    if (!rule) throw new Error("Add an active company user before creating notification rules");
    return rule._id;
  },
});

export const saveRule = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.optional(v.id("lcmsNotificationRules")),
    name: v.string(),
    entityType,
    leadDays: v.number(),
    escalateAfterDays: v.number(),
    channels: v.array(channel),
    recipientRoles: v.array(v.string()),
    recipientPersonIds: v.array(v.id("lcmsPeople")),
    escalationRoles: v.array(v.string()),
    escalationPersonIds: v.array(v.id("lcmsPeople")),
    active: v.boolean(),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const name = args.name.trim();
    if (!name || name.length > 120) throw new Error("Rule name must be 1–120 characters");
    if (!ENTITY_TYPES.includes(args.entityType)) throw new Error("Unknown notification entity type");
    const leadDays = Math.round(args.leadDays);
    const escalateAfterDays = Math.round(args.escalateAfterDays);
    if (leadDays < 1 || leadDays > 365) throw new Error("Lead days must be between 1 and 365");
    if (escalateAfterDays < 0 || escalateAfterDays > 180) {
      throw new Error("Escalation days must be between 0 and 180");
    }
    const channels = Array.from(new Set(args.channels));
    if (channels.length === 0) throw new Error("Choose at least one notification channel");
    if (!channels.every((item) => CHANNELS.includes(item))) throw new Error("Unknown channel");
    const recipientRoles = Array.from(new Set(args.recipientRoles.map((role) => role.trim()).filter(Boolean)));
    const escalationRoles = Array.from(
      new Set(args.escalationRoles.map((role) => role.trim()).filter(Boolean))
    );
    if (recipientRoles.length === 0 && args.recipientPersonIds.length === 0) {
      throw new Error("Choose at least one recipient role or responsible person");
    }
    const people = await ctx.db
      .query("lcmsPeople")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    const personIds = new Set(people.map((person) => person._id));
    for (const id of [...args.recipientPersonIds, ...args.escalationPersonIds]) {
      if (!personIds.has(id)) throw new Error("Responsible person not found");
    }
    const now = tsNow();
    const fields = {
      name,
      entityType: args.entityType,
      leadDays,
      escalateAfterDays,
      channels,
      recipientRoles,
      recipientPersonIds: args.recipientPersonIds,
      escalationRoles,
      escalationPersonIds: args.escalationPersonIds,
      active: args.active,
      updatedAt: now,
    };
    let id = args.id;
    if (id) {
      const existing = await ctx.db.get(id);
      if (!existing || existing.orgId !== args.orgId) throw new Error("Notification rule not found");
      await ctx.db.patch(id, fields);
    } else {
      id = await ctx.db.insert("lcmsNotificationRules", {
        orgId: args.orgId,
        ...fields,
        createdBy: me._id,
        createdAt: now,
      });
    }
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "notification_rule",
      id,
      args.id ? "notification_rule.updated" : "notification_rule.created",
      me._id,
      undefined,
      { name, entityType: args.entityType }
    );
    return id;
  },
});

export const removeRule = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsNotificationRules"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const row = await ctx.db.get(args.id);
    if (!row || row.orgId !== args.orgId) throw new Error("Notification rule not found");
    await ctx.db.patch(args.id, { active: false, updatedAt: tsNow() });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "notification_rule",
      args.id,
      "notification_rule.disabled",
      me._id,
      { active: row.active },
      { active: false }
    );
    return true;
  },
});

export const buildQueue = mutation({
  args: {
    secret: v.string(),
    now: v.number(),
    orgId: v.optional(v.id("organizations")),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const orgs = args.orgId
      ? [await ctx.db.get(args.orgId)]
      : await ctx.db.query("organizations").collect();
    const today = todayIso(args.now);
    let created = 0;
    for (const org of orgs) {
      if (!org || !org.active || org.deletedAt) continue;
      const sub = await ctx.db
        .query("moduleSubscriptions")
        .withIndex("by_org_module", (q) => q.eq("orgId", org._id).eq("module", "lcms"))
        .unique();
      if (!sub || sub.status === "canceled" || sub.status === "past_due") continue;
      if (sub.status === "trial" && sub.trialEndsAt != null && sub.trialEndsAt <= args.now) continue;
      if (sub.currentPeriodEnd != null && sub.currentPeriodEnd <= args.now && sub.status !== "trial") {
        continue;
      }

      let rules = await ctx.db
        .query("lcmsNotificationRules")
        .withIndex("by_org_active", (q) => q.eq("orgId", org._id).eq("active", true))
        .collect();
      if (rules.length === 0) {
        const anyRule = await ctx.db
          .query("lcmsNotificationRules")
          .withIndex("by_org", (q) => q.eq("orgId", org._id))
          .first();
        if (!anyRule) {
          const seeded = await ensureDefaultRule(ctx, org._id);
          if (seeded && seeded.active) rules = [seeded];
        }
      }
      if (rules.length === 0) continue;

      // Recover deliveries that were claimed but never finished.
      const processing = await ctx.db
        .query("lcmsNotificationQueue")
        .withIndex("by_org_status", (q) => q.eq("orgId", org._id).eq("status", "processing"))
        .collect();
      for (const row of processing) {
        if (row.updatedAt < args.now - 60 * 60_000) {
          await ctx.db.patch(row._id, { status: "pending", nextAttemptAt: args.now, updatedAt: args.now });
        }
      }

      const [licences, policies, items, findings, actions, audits] = await Promise.all([
        ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsComplianceItems").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
        ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", org._id)).collect(),
      ]);

      const candidates: Array<{
        entityType: string;
        entityId: string;
        title: string;
        dueDate: string;
      }> = [];
      for (const licence of licences) {
        if (licence.deletedAt || !licence.expiryDate) continue;
        candidates.push({ entityType: "licence", entityId: licence._id, title: licence.title, dueDate: licence.expiryDate });
      }
      for (const policy of policies) {
        if (policy.deletedAt || policy.status === "retired") continue;
        const dueDate = policy.nextReviewDate ?? policy.reviewDate;
        if (!dueDate) continue;
        candidates.push({ entityType: "policy", entityId: policy._id, title: policy.title, dueDate });
      }
      for (const item of items) {
        if (item.deletedAt || item.status === "compliant" || !item.dueDate) continue;
        candidates.push({ entityType: "obligation", entityId: item._id, title: item.requirement, dueDate: item.dueDate });
      }
      for (const action of actions) {
        if (action.status === "completed" || action.status === "verified" || !action.dueDate) continue;
        candidates.push({ entityType: "action", entityId: action._id, title: action.title, dueDate: action.dueDate });
      }
      for (const finding of findings) {
        if (finding.status === "closed" || !finding.dueDate) continue;
        candidates.push({ entityType: "finding", entityId: finding._id, title: finding.finding, dueDate: finding.dueDate });
      }
      for (const audit of audits) {
        if (audit.deletedAt || audit.status === "completed" || audit.status === "closed") continue;
        candidates.push({ entityType: "audit", entityId: audit._id, title: audit.title, dueDate: audit.startDate });
      }

      for (const rule of rules) {
        const reminderRecipients = await resolveRecipients(ctx, org._id, rule, "reminder");
        const escalationRecipients = await resolveRecipients(ctx, org._id, rule, "escalation");
        for (const candidate of candidates) {
          if (rule.entityType !== "all" && rule.entityType !== candidate.entityType) continue;
          const reminderWindow = candidate.dueDate >= today && candidate.dueDate <= addDays(today, rule.leadDays);
          const overdueDays = daysBetween(candidate.dueDate, today);
          const escalation = candidate.dueDate < today && overdueDays >= rule.escalateAfterDays;
          if (!reminderWindow && !escalation) continue;
          const level = escalation ? "escalation" : "reminder";
          const levelRecipients = escalation ? escalationRecipients : reminderRecipients;
          for (const recipient of levelRecipients) {
            for (const channel of rule.channels) {
              if (channel === "in_app" && !recipient.userId) continue;
              if (channel === "email" && !recipient.email) continue;
              if (channel === "sms" && !recipient.phone) continue;
              const dedupeKey = [
                "lcms",
                rule._id,
                candidate.entityType,
                candidate.entityId,
                level,
                channel,
                recipient.key,
                candidate.dueDate,
              ].join(":");
              const existing = await ctx.db
                .query("lcmsNotificationQueue")
                .withIndex("by_dedupe", (q) => q.eq("dedupeKey", dedupeKey))
                .first();
              if (existing) continue;
              await ctx.db.insert("lcmsNotificationQueue", {
                orgId: org._id,
                ruleId: rule._id,
                ruleName: rule.name,
                entityType: candidate.entityType,
                entityId: candidate.entityId,
                entityTitle: candidate.title,
                dueDate: candidate.dueDate,
                level,
                channel,
                recipientUserId: recipient.userId as never,
                recipientName: recipient.name,
                recipientEmail: recipient.email,
                recipientPhone: recipient.phone,
                dedupeKey,
                status: "pending",
                attempts: 0,
                nextAttemptAt: args.now,
                createdAt: args.now,
                updatedAt: args.now,
              });
              created += 1;
            }
          }
        }
      }
    }
    return { created };
  },
});

export const claimDeliveries = mutation({
  args: {
    secret: v.string(),
    now: v.number(),
    limit: v.optional(v.number()),
    orgId: v.optional(v.id("organizations")),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const limit = Math.min(100, Math.max(1, Math.round(args.limit ?? 50)));
    const rows = await ctx.db
      .query("lcmsNotificationQueue")
      .withIndex("by_status_next", (q) => q.eq("status", "pending").lte("nextAttemptAt", args.now))
      .take(limit * 2);
    const selected = rows
      .filter((row) => !args.orgId || row.orgId === args.orgId)
      .slice(0, limit);
    for (const row of selected) {
      await ctx.db.patch(row._id, {
        status: "processing",
        claimedAt: args.now,
        updatedAt: args.now,
      });
    }
    return selected;
  },
});

async function recordDelivery(
  ctx: MutationCtx,
  row: any,
  status: "sent" | "failed" | "skipped",
  error: string | undefined,
  now: number
) {
  const attempts = row.attempts + 1;
  let nextStatus: "pending" | "sent" | "failed" | "skipped" = status;
  let nextAttemptAt = now;
  if (status === "failed") {
    if (attempts >= 3) nextStatus = "failed";
    else {
      nextStatus = "pending";
      nextAttemptAt = now + (attempts === 1 ? 15 * 60_000 : attempts === 2 ? 60 * 60_000 : 6 * 60 * 60_000);
    }
  }
  await ctx.db.patch(row._id, {
    status: nextStatus,
    attempts,
    nextAttemptAt,
    lastError: error,
    sentAt: status === "sent" ? now : row.sentAt,
    updatedAt: now,
  });
  await ctx.db.insert("lcmsReminderLog", {
    orgId: row.orgId,
    entityType: row.entityType,
    entityId: row.entityId,
    kind: row.level,
    channel: row.channel,
    recipient: row.recipientEmail || row.recipientPhone || row.recipientName,
    recipientUserId: row.recipientUserId,
    ruleId: row.ruleId,
    ruleName: row.ruleName,
    level: row.level,
    attempt: attempts,
    dedupeKey: row.dedupeKey,
    sentAt: now,
    status,
    error,
  });
  return { status: nextStatus, attempts, nextAttemptAt };
}

export const markDelivery = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    queueId: v.id("lcmsNotificationQueue"),
    status: v.union(v.literal("sent"), v.literal("failed"), v.literal("skipped")),
    error: v.optional(v.string()),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const row = await ctx.db.get(args.queueId);
    if (!row || row.orgId !== args.orgId) throw new Error("Notification delivery not found");
    return recordDelivery(ctx, row, args.status, args.error?.slice(0, 500), args.now);
  },
});

export const deliverInApp = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    queueId: v.id("lcmsNotificationQueue"),
    userId: v.id("users"),
    now: v.number(),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const row = await ctx.db.get(args.queueId);
    if (!row || row.orgId !== args.orgId) throw new Error("Notification delivery not found");
    if (row.recipientUserId !== args.userId) throw new Error("Notification recipient mismatch");
    const label = row.level === "escalation" ? "Escalated compliance deadline" : "Compliance reminder";
    await pushNotification(ctx, args.orgId, {
      userId: args.userId,
      type: "lcms_deadline",
      title: `${label}: ${row.entityTitle}`.slice(0, 180),
      body: `Due ${row.dueDate}. Open the Legal & Compliance workspace to review it.`,
      link: linkFor(row.entityType),
    });
    return recordDelivery(ctx, row, "sent", undefined, args.now);
  },
});

export const listDeliveryLog = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const limit = Math.min(100, Math.max(1, Math.round(args.limit ?? 30)));
    const [rows, pending, failed] = await Promise.all([
      ctx.db
        .query("lcmsReminderLog")
        .withIndex("by_org_sent", (q) => q.eq("orgId", args.orgId))
        .order("desc")
        .take(limit),
      ctx.db
        .query("lcmsNotificationQueue")
        .withIndex("by_org_status", (q) => q.eq("orgId", args.orgId).eq("status", "pending"))
        .collect(),
      ctx.db
        .query("lcmsNotificationQueue")
        .withIndex("by_org_status", (q) => q.eq("orgId", args.orgId).eq("status", "failed"))
        .collect(),
    ]);
    return {
      rows: rows.map((row) => ({
        _id: row._id,
        entityType: row.entityType,
        entityId: row.entityId,
        kind: row.kind,
        channel: row.channel,
        recipient: row.recipient,
        ruleName: row.ruleName ?? null,
        level: row.level ?? null,
        attempt: row.attempt ?? null,
        sentAt: row.sentAt,
        status: row.status,
        error: row.error ?? null,
      })),
      pending: pending.length,
      failed: failed.length,
    };
  },
});

export const testNotification = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    await pushNotification(ctx, args.orgId, {
      userId: me._id,
      type: "lcms_test",
      title: "LCMS notification test",
      body: "Your compliance notification settings are working. This is a test message.",
      link: "/lcms?tab=notifications",
    });
    return { email: me.email, phone: me.phone ?? null, name: me.name };
  },
});
