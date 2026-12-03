import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTestBackend } from "./helpers/convex";

process.env.CONVEX_SERVER_SECRET = "test-secret";
const SECRET = "test-secret";

async function setup() {
  const t = makeTestBackend();
  const now = Date.now();
  const orgA = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org A", slug: "org-ai-a", active: true, createdAt: now })
  );
  const orgB = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org B", slug: "org-ai-b", active: true, createdAt: now })
  );
  const user = (orgId: any, name: string, email: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        orgId,
        name,
        email,
        passwordHash: "x",
        role: "admin",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      })
    );
  const userA = await user(orgA, "Alice", "alice@ai.test");
  const userB = await user(orgB, "Bob", "bob@ai.test");
  return { t, orgA, orgB, userA, userB };
}

describe("LCMS AI extraction records", () => {
  it("stores suggestions, requires review state and isolates tenants", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const id = await t.mutation(api.lcmsAi.createExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      kind: "policy",
      inputType: "text",
      inputExcerpt: "A policy excerpt",
      result: { title: "Health and safety policy" },
      model: "deepseek-test",
      confidence: 0.82,
      warnings: ["A date was missing"],
    });

    const row = await t.query(api.lcmsAi.getExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id,
    });
    expect(row.status).toBe("pending");
    expect(row.confidence).toBe(0.82);
    expect(row.warnings).toEqual(["A date was missing"]);

    const list = await t.query(api.lcmsAi.listExtractions, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(list).toHaveLength(1);

    await expect(
      t.query(api.lcmsAi.getExtraction, {
        secret: SECRET,
        orgId: orgB,
        actorId: userB,
        id,
      })
    ).rejects.toThrow(/not found/i);

    await t.mutation(api.lcmsAi.markExtractionApplied, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id,
      targetIds: ["policy-1"],
    });
    const applied = await t.query(api.lcmsAi.getExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id,
    });
    expect(applied.status).toBe("applied");
    expect(applied.targetIds).toEqual(["policy-1"]);

    await expect(
      t.mutation(api.lcmsAi.markExtractionApplied, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        id,
        targetIds: ["policy-2"],
      })
    ).rejects.toThrow(/already been used/i);

    const dismissedId = await t.mutation(api.lcmsAi.createExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      kind: "obligations",
      inputType: "text",
      result: { obligations: [] },
      warnings: [],
    });
    await t.mutation(api.lcmsAi.dismissExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: dismissedId,
    });
    const dismissed = await t.query(api.lcmsAi.getExtraction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: dismissedId,
    });
    expect(dismissed.status).toBe("dismissed");
  });
});
