import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTestBackend } from "./helpers/convex";

process.env.CONVEX_SERVER_SECRET = "test-secret";
const SECRET = "test-secret";

async function setup() {
  const t = makeTestBackend();
  const now = Date.now();
  const orgA = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org A", slug: "org-a", active: true, createdAt: now })
  );
  const orgB = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org B", slug: "org-b", active: true, createdAt: now })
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
  const userA = await user(orgA, "Alice", "alice@phase3.test");
  const userB = await user(orgB, "Bob", "bob@phase3.test");
  return { t, orgA, orgB, userA, userB };
}

function config(greenMax = 5, amberMax = 10) {
  return {
    name: "Custom 5 by 5",
    scaleMin: 1,
    scaleMax: 5,
    likelihoodLabels: ["Rare", "Unlikely", "Possible", "Likely", "Almost certain"],
    impactLabels: ["Negligible", "Minor", "Moderate", "Major", "Severe"],
    greenMax,
    amberMax,
    active: true,
  };
}

describe("LCMS Phase 3 risk engine and self-assessment", () => {
  it("uses configurable risk thresholds and preserves historical assessment snapshots", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const configId = await t.mutation(api.lcmsRisk.saveRiskConfig, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      ...config(),
    });
    const obligation = await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Assess a configurable risk",
      frequency: "annual",
      status: "not_assessed",
    });
    const first = await t.mutation(api.lcms.assessRisk, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: obligation,
      likelihood: 3,
      impact: 3,
      note: "Initial assessment",
    });
    expect(first).toMatchObject({ score: 9, band: "amber" });

    await t.mutation(api.lcmsRisk.saveRiskConfig, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: configId as never,
      ...config(9, 15),
    });
    const second = await t.mutation(api.lcms.assessRisk, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: obligation,
      likelihood: 3,
      impact: 3,
    });
    expect(second).toMatchObject({ score: 9, band: "green" });

    const history = await t.query(api.lcmsRisk.listRiskAssessments, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      complianceItemId: obligation,
    });
    expect(history).toHaveLength(2);
    expect(
      history.some((row: any) => row.band === "green" && row.configSnapshot.greenMax === 9)
    ).toBe(true);
    expect(
      history.some((row: any) => row.band === "amber" && row.configSnapshot.greenMax === 5)
    ).toBe(true);

    await expect(
      t.mutation(api.lcmsRisk.saveRiskConfig, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        ...config(10, 9),
      })
    ).rejects.toThrow(/thresholds/i);

    const orgBConfig = await t.query(api.lcmsRisk.getRiskConfig, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
    });
    expect(orgBConfig.activeId).toBeNull();
    expect(orgBConfig.active.name).toMatch(/default/i);
  });

  it("scores assessments, locks completed answers and creates corrective actions", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const templateId = await t.mutation(api.lcmsAssessments.createTemplate, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Phase 3 test template",
      description: "Four weighted questions",
      questions: [
        { id: "q1", prompt: "Question one", weight: 2 },
        { id: "q2", prompt: "Question two", weight: 2 },
        { id: "q3", prompt: "Question three", weight: 1 },
        { id: "q4", prompt: "Question four", weight: 1 },
      ],
    });
    const assessmentId = await t.mutation(api.lcmsAssessments.createAssessment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      templateId,
      title: "Q4 baseline assessment",
      period: "2026-Q4",
    });
    const person = await t.mutation(api.lcms.createPerson, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Assessment Owner",
    });
    await t.mutation(api.lcmsAssessments.saveAnswers, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assessmentId,
      answers: [
        { questionId: "q1", answer: "yes" },
        { questionId: "q2", answer: "partial", notes: "Partially evidenced" },
        { questionId: "q3", answer: "no" },
        { questionId: "q4", answer: "not_applicable" },
      ],
    });
    const submitted = await t.mutation(api.lcmsAssessments.submitAssessment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assessmentId,
    });
    expect(submitted).toMatchObject({
      score: 3,
      maxScore: 5,
      percentage: 60,
      riskBand: "amber",
      alreadySubmitted: false,
    });

    await expect(
      t.mutation(api.lcmsAssessments.saveAnswers, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        id: assessmentId,
        answers: [{ questionId: "q1", answer: "no" }],
      })
    ).rejects.toThrow(/locked/i);

    const actions = await t.mutation(api.lcmsAssessments.createActionsFromAssessment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assessmentId,
    });
    expect(actions.created).toBe(2);
    const allActions = await t.query(api.lcms.listActions, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    const generated = allActions.filter((action) => action.source === "Self-assessment");
    expect(generated).toHaveLength(2);
    expect(generated.some((action) => action.priority === "high")).toBe(true);
    expect(generated.some((action) => action.priority === "normal")).toBe(true);
    const again = await t.mutation(api.lcmsAssessments.createActionsFromAssessment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assessmentId,
    });
    expect(again.created).toBe(0);

    const detail = await t.query(api.lcmsAssessments.getAssessment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assessmentId,
    });
    expect(detail.assessment.percentage).toBe(60);
    expect(detail.answers.filter((answer) => answer.actionId)).toHaveLength(2);

    const foreignAssessment = await t.mutation(api.lcmsAssessments.createAssessment, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
      templateId: (
        await t.mutation(api.lcmsAssessments.createTemplate, {
          secret: SECRET,
          orgId: orgB,
          actorId: userB,
          name: "Foreign template",
          questions: [{ id: "q1", prompt: "Foreign question", weight: 1 }],
        })
      ) as never,
      title: "Foreign assessment",
      period: "2026-Q4",
    });
    await expect(
      t.query(api.lcmsAssessments.getAssessment, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        id: foreignAssessment,
      })
    ).rejects.toThrow(/not found/i);
    expect(person).toBeTruthy();
  });

  it("creates a starter template once per organisation", async () => {
    const { t, orgA, userA } = await setup();
    const first = await t.mutation(api.lcmsAssessments.ensureDefaultTemplate, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    const second = await t.mutation(api.lcmsAssessments.ensureDefaultTemplate, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(second).toBe(first);
    const templates = await t.query(api.lcmsAssessments.listTemplates, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(templates).toHaveLength(1);
    expect(templates[0].questionCount).toBe(10);
  });
});
