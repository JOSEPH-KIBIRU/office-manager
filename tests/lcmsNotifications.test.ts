import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTestBackend } from "./helpers/convex";

process.env.CONVEX_SERVER_SECRET = "test-secret";
const SECRET = "test-secret";
const DAY = 24 * 60 * 60 * 1000;

function iso(offsetDays: number) {
  return new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
}

async function setup() {
  const t = makeTestBackend();
  const now = Date.now();
  const orgA = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Notify A", slug: "notify-a", active: true, createdAt: now })
  );
  const orgB = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Notify B", slug: "notify-b", active: true, createdAt: now })
  );
  const user = (orgId: any, name: string, email: string, phone: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        orgId,
        name,
        email,
        phone,
        passwordHash: "x",
        role: "admin",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      })
    );
  const userA = await user(orgA, "Alice", "alice@notify.test", "0700000001");
  const userB = await user(orgB, "Bob", "bob@notify.test", "0700000002");
  for (const orgId of [orgA, orgB]) {
    await t.run((ctx) =>
      ctx.db.insert("moduleSubscriptions", {
        orgId,
        module: "lcms",
        plan: "lcms_starter",
        status: "active",
        cancelAtPeriodEnd: false,
        startedAt: now,
        updatedAt: now,
      })
    );
  }
  return { t, orgA, orgB, userA, userB, now };
}

describe("LCMS notification queue and escalation", () => {
  it("queues reminders once, supports channels, retry and escalation", async () => {
    const { t, orgA, orgB, userA, userB, now } = await setup();
    const ruleId = await t.mutation(api.lcmsNotifications.saveRule, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "All compliance deadlines",
      entityType: "all",
      leadDays: 30,
      escalateAfterDays: 5,
      channels: ["email", "in_app"],
      recipientRoles: ["admin"],
      recipientPersonIds: [],
      escalationRoles: ["admin"],
      escalationPersonIds: [],
      active: true,
    });
    expect(ruleId).toBeTruthy();

    await t.mutation(api.lcms.createLicence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Renew soon licence",
      status: "active",
      expiryDate: iso(3),
    });
    await t.mutation(api.lcms.createLicence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Overdue licence",
      status: "expired",
      expiryDate: iso(-10),
    });

    const first = await t.mutation(api.lcmsNotifications.buildQueue, {
      secret: SECRET,
      now,
      orgId: orgA,
    });
    expect(first.created).toBe(4);
    const second = await t.mutation(api.lcmsNotifications.buildQueue, {
      secret: SECRET,
      now,
      orgId: orgA,
    });
    expect(second.created).toBe(0);

    const claimed = await t.mutation(api.lcmsNotifications.claimDeliveries, {
      secret: SECRET,
      now,
      orgId: orgA,
      limit: 50,
    });
    expect(claimed).toHaveLength(4);
    expect(claimed.every((row: any) => row.orgId === orgA)).toBe(true);
    expect(claimed.some((row: any) => row.level === "reminder")).toBe(true);
    expect(claimed.some((row: any) => row.level === "escalation")).toBe(true);
    expect(claimed.some((row: any) => row.channel === "email")).toBe(true);
    expect(claimed.some((row: any) => row.channel === "in_app")).toBe(true);

    const inApp = claimed.find((row: any) => row.channel === "in_app" && row.level === "reminder") as any;
    await t.mutation(api.lcmsNotifications.deliverInApp, {
      secret: SECRET,
      orgId: orgA,
      queueId: inApp._id,
      userId: userA,
      now,
    });
    const notifications = await t.query(api.notifications.listForUser, {
      secret: SECRET,
      orgId: orgA,
      userId: userA,
    });
    expect(notifications.items.some((item: any) => item.type === "lcms_deadline")).toBe(true);

    const email = claimed.find((row: any) => row.channel === "email") as any;
    await t.mutation(api.lcmsNotifications.markDelivery, {
      secret: SECRET,
      orgId: orgA,
      queueId: email._id,
      status: "sent",
      now,
    });
    const failing = claimed.find((row: any) => row.channel === "email" && row.level === "escalation") as any;
    await t.mutation(api.lcmsNotifications.markDelivery, {
      secret: SECRET,
      orgId: orgA,
      queueId: failing._id,
      status: "failed",
      error: "provider unavailable",
      now,
    });

    const tooSoon = await t.mutation(api.lcmsNotifications.claimDeliveries, {
      secret: SECRET,
      now: now + 5 * 60_000,
      orgId: orgA,
      limit: 50,
    });
    expect(tooSoon.some((row: any) => row._id === failing._id)).toBe(false);
    const retry = await t.mutation(api.lcmsNotifications.claimDeliveries, {
      secret: SECRET,
      now: now + 16 * 60_000,
      orgId: orgA,
      limit: 50,
    });
    expect(retry.some((row: any) => row._id === failing._id)).toBe(true);

    const log = await t.query(api.lcmsNotifications.listDeliveryLog, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(log.rows.length).toBeGreaterThanOrEqual(3);
    expect(log.rows.some((row: any) => row.status === "failed")).toBe(true);
    expect(log.rows.some((row: any) => row.level === "escalation")).toBe(true);

    await expect(
      t.query(api.lcmsNotifications.listDeliveryLog, {
        secret: SECRET,
        orgId: orgB,
        actorId: userB,
      })
    ).resolves.toMatchObject({ rows: [], pending: 0, failed: 0 });

    await expect(
      t.mutation(api.lcmsNotifications.saveRule, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        name: "Invalid rule",
        entityType: "all",
        leadDays: 30,
        escalateAfterDays: 5,
        channels: [],
        recipientRoles: ["admin"],
        recipientPersonIds: [],
        escalationRoles: [],
        escalationPersonIds: [],
        active: true,
      })
    ).rejects.toThrow(/channel/i);
  });

  it("seeds a default rule and rejects a rule with no recipients", async () => {
    const { t, orgA, userA } = await setup();
    const defaultId = await t.mutation(api.lcmsNotifications.ensureDefaultRules, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(defaultId).toBeTruthy();
    const rules = await t.query(api.lcmsNotifications.listRules, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(rules).toHaveLength(1);
    expect(rules[0].channels).toContain("email");

    await expect(
      t.mutation(api.lcmsNotifications.saveRule, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        name: "No recipients",
        entityType: "all",
        leadDays: 30,
        escalateAfterDays: 5,
        channels: ["email"],
        recipientRoles: [],
        recipientPersonIds: [],
        escalationRoles: [],
        escalationPersonIds: [],
        active: true,
      })
    ).rejects.toThrow(/recipient/i);
  });
});
