import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";
import { recordLcmsHistory } from "./lcmsHistory";

const answerValue = v.union(
  v.literal("yes"),
  v.literal("partial"),
  v.literal("no"),
  v.literal("not_applicable")
);

const questionValidator = v.object({
  id: v.string(),
  prompt: v.string(),
  guidance: v.optional(v.string()),
  weight: v.number(),
  correctiveAction: v.optional(v.string()),
});

const DEFAULT_QUESTIONS = [
  {
    id: "q1",
    prompt: "Do we maintain a current register of legal and regulatory obligations?",
    guidance: "The register should identify the legal source, regulator, owner and review date.",
    weight: 2,
    correctiveAction: "Build or refresh the legal obligations register and assign an owner.",
  },
  {
    id: "q2",
    prompt: "Are compliance responsibilities assigned to named owners or departments?",
    guidance: "Every material obligation should have an accountable owner.",
    weight: 2,
    correctiveAction: "Assign owners, approvers or reviewers using the responsibility matrix.",
  },
  {
    id: "q3",
    prompt: "Are licences and permits tracked with expiry reminders?",
    guidance: "Include issue dates, expiry dates, renewal owners and reminder lead times.",
    weight: 1,
    correctiveAction: "Add missing licences and configure reminder lead times.",
  },
  {
    id: "q4",
    prompt: "Are policies reviewed and approved at planned intervals?",
    guidance: "Check that review dates are current and approvals are recorded.",
    weight: 2,
    correctiveAction: "Schedule policy reviews and record approvals.",
  },
  {
    id: "q5",
    prompt: "Is evidence retained for material compliance obligations?",
    guidance: "Evidence should be linked to the obligation, action or control it supports.",
    weight: 2,
    correctiveAction: "Link supporting documents as evidence and record review decisions.",
  },
  {
    id: "q6",
    prompt: "Are compliance risks assessed using likelihood and impact?",
    guidance: "Use the organisation's approved risk matrix and record the assessment date.",
    weight: 2,
    correctiveAction: "Assess unrated obligations and document the risk rationale.",
  },
  {
    id: "q7",
    prompt: "Are audits or compliance self-assessments completed on schedule?",
    guidance: "Planned reviews should have an owner, period and completion date.",
    weight: 2,
    correctiveAction: "Schedule the next audit or self-assessment cycle.",
  },
  {
    id: "q8",
    prompt: "Are corrective actions tracked through to verified closure?",
    guidance: "Actions should have an owner, due date and closure evidence where required.",
    weight: 2,
    correctiveAction: "Review open corrective actions and verify closure evidence.",
  },
  {
    id: "q9",
    prompt: "Are staff aware of the compliance policies relevant to their work?",
    guidance: "Consider induction, refresher training and acknowledgement records.",
    weight: 1,
    correctiveAction: "Plan compliance awareness or refresher training.",
  },
  {
    id: "q10",
    prompt: "Are regulatory changes monitored and assessed for impact?",
    guidance: "Changes should be reviewed by a responsible person before obligations are updated.",
    weight: 2,
    correctiveAction: "Assign regulatory monitoring and document impact assessments.",
  },
];

function cleanQuestions(input?: Array<any>) {
  const source = input?.length ? input : DEFAULT_QUESTIONS;
  if (source.length > 100) throw new Error("A template can contain at most 100 questions");
  const ids = new Set<string>();
  return source.map((question: any, index: number) => {
    const id = String(question.id ?? `q${index + 1}`).trim();
    const prompt = String(question.prompt ?? "").trim();
    if (!id || id.length > 80) throw new Error("Question IDs must be 1–80 characters");
    if (ids.has(id)) throw new Error("Question IDs must be unique");
    ids.add(id);
    if (!prompt || prompt.length > 500) throw new Error("Question prompts must be 1–500 characters");
    const weight = Math.round(Number(question.weight ?? 1));
    if (!Number.isFinite(weight) || weight < 1 || weight > 5) {
      throw new Error("Question weights must be between 1 and 5");
    }
    const guidance = String(question.guidance ?? "").trim();
    const correctiveAction = String(question.correctiveAction ?? "").trim();
    return {
      id,
      prompt,
      guidance: guidance ? guidance.slice(0, 1000) : undefined,
      weight,
      correctiveAction: correctiveAction ? correctiveAction.slice(0, 500) : undefined,
    };
  });
}

async function tenantRef(ctx: any, orgId: any, id: any, label: string) {
  if (id == null) return null;
  const doc = await ctx.db.get(id);
  if (!doc || doc.orgId !== orgId) throw new Error(`${label} not found`);
  return doc;
}

async function requireEvidenceDocument(ctx: any, orgId: any, id: any, me: any) {
  if (id == null) return null;
  const doc = await ctx.db.get(id);
  if (!doc || doc.orgId !== orgId || doc.deletedAt) throw new Error("Evidence document not found");
  if (me.role === "admin") return doc;
  const owner = doc.ownerPersonId ? await ctx.db.get(doc.ownerPersonId) : undefined;
  let visible = doc.visibility === "org";
  if (doc.visibility === "department") {
    visible = !!doc.departmentId && doc.departmentId === me.departmentId;
  }
  if (doc.visibility === "restricted") {
    visible = !!owner && owner.userId === me._id;
  }
  if (!visible) throw new Error("Evidence document not found");
  return doc;
}

export const listTemplates = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const rows = await ctx.db
      .query("lcmsAssessmentTemplates")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .collect();
    return rows
      .sort((a, b) => Number(b.active) - Number(a.active) || b.version - a.version)
      .map((template) => ({ ...template, questionCount: template.questions.length }));
  },
});

export const createTemplate = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    name: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    questions: v.optional(v.array(questionValidator)),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const name = args.name.trim();
    if (!name || name.length > 120) throw new Error("Template name must be 1–120 characters");
    const questions = cleanQuestions(args.questions);
    const now = tsNow();
    const id = await ctx.db.insert("lcmsAssessmentTemplates", {
      orgId: args.orgId,
      name,
      description: args.description?.trim() || undefined,
      category: args.category?.trim() || undefined,
      version: 1,
      active: true,
      questions,
      createdBy: me._id,
      createdAt: now,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "assessment_template",
      id,
      "assessment_template.created",
      me._id,
      undefined,
      { name, questions: questions.length }
    );
    return id;
  },
});

export const ensureDefaultTemplate = mutation({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const existing = await ctx.db
      .query("lcmsAssessmentTemplates")
      .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
      .first();
    if (existing) return existing._id;
    const now = tsNow();
    return ctx.db.insert("lcmsAssessmentTemplates", {
      orgId: args.orgId,
      name: "Starter compliance self-assessment",
      description:
        "A ten-question baseline covering obligations, ownership, evidence, risk, audits and corrective actions.",
      category: "Baseline",
      version: 1,
      active: true,
      questions: cleanQuestions(DEFAULT_QUESTIONS),
      createdBy: me._id,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const listAssessments = query({
  args: { secret: v.string(), orgId: v.id("organizations"), actorId: v.id("users") },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const [rows, templates, people] = await Promise.all([
      ctx.db.query("lcmsAssessments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db
        .query("lcmsAssessmentTemplates")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect(),
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const templateMap = new Map(templates.map((t) => [t._id as string, t.name] as const));
    const peopleMap = new Map(people.map((p) => [p._id as string, p.name] as const));
    return rows
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((assessment) => ({
        ...assessment,
        templateName: templateMap.get(assessment.templateId as string) ?? null,
        ownerName: assessment.ownerPersonId
          ? peopleMap.get(assessment.ownerPersonId as string) ?? null
          : null,
        progress:
          assessment.questionCount > 0
            ? Math.round((assessment.answeredCount / assessment.questionCount) * 100)
            : 0,
      }));
  },
});

export const getAssessment = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAssessments"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    await requireMember(ctx, args.orgId, args.actorId);
    const assessment = await ctx.db.get(args.id);
    if (!assessment || assessment.orgId !== args.orgId) throw new Error("Assessment not found");
    const [template, answers, people, departments, obligations] = await Promise.all([
      ctx.db.get(assessment.templateId),
      ctx.db
        .query("lcmsAssessmentAnswers")
        .withIndex("by_org_assessment", (q) =>
          q.eq("orgId", args.orgId).eq("assessmentId", args.id)
        )
        .collect(),
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("departments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db
        .query("lcmsComplianceItems")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect(),
    ]);
    if (!template || template.orgId !== args.orgId) throw new Error("Assessment template not found");
    const personMap = new Map(people.map((p) => [p._id as string, p.name] as const));
    const departmentMap = new Map(departments.map((d) => [d._id as string, d.name] as const));
    const obligationMap = new Map(
      obligations.map((o) => [o._id as string, o.requirement] as const)
    );
    return {
      assessment: {
        ...assessment,
        ownerName: assessment.ownerPersonId
          ? personMap.get(assessment.ownerPersonId as string) ?? null
          : null,
        departmentName: assessment.departmentId
          ? departmentMap.get(assessment.departmentId as string) ?? null
          : null,
        obligationText: assessment.obligationId
          ? obligationMap.get(assessment.obligationId as string) ?? null
          : null,
      },
      template,
      answers,
    };
  },
});

export const createAssessment = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    templateId: v.id("lcmsAssessmentTemplates"),
    title: v.string(),
    period: v.string(),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    obligationId: v.optional(v.id("lcmsComplianceItems")),
    dueDate: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const template = await ctx.db.get(args.templateId);
    if (!template || template.orgId !== args.orgId) throw new Error("Assessment template not found");
    await tenantRef(ctx, args.orgId, args.departmentId, "Department");
    await tenantRef(ctx, args.orgId, args.ownerPersonId, "Responsible person");
    await tenantRef(ctx, args.orgId, args.obligationId, "Obligation");
    const title = args.title.trim();
    const period = args.period.trim();
    if (!title || title.length > 200) throw new Error("Assessment title must be 1–200 characters");
    if (!period || period.length > 40) throw new Error("Assessment period is required");
    const now = tsNow();
    const id = await ctx.db.insert("lcmsAssessments", {
      orgId: args.orgId,
      templateId: args.templateId,
      templateVersion: template.version,
      title,
      period,
      status: "draft",
      departmentId: args.departmentId,
      ownerPersonId: args.ownerPersonId,
      obligationId: args.obligationId,
      dueDate: args.dueDate || undefined,
      questionCount: template.questions.length,
      answeredCount: 0,
      createdBy: me._id,
      createdAt: now,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "assessment",
      id,
      "assessment.created",
      me._id,
      undefined,
      { title, templateId: args.templateId, period }
    );
    return id;
  },
});

export const saveAnswers = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAssessments"),
    answers: v.array(
      v.object({
        questionId: v.string(),
        answer: answerValue,
        notes: v.optional(v.string()),
        evidenceDocumentId: v.optional(v.id("lcmsDocuments")),
      })
    ),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const assessment = await ctx.db.get(args.id);
    if (!assessment || assessment.orgId !== args.orgId) throw new Error("Assessment not found");
    if (assessment.status === "completed" || assessment.status === "reviewed") {
      throw new Error("Completed assessments are locked and cannot be edited");
    }
    const template = await ctx.db.get(assessment.templateId);
    if (!template || template.orgId !== args.orgId) throw new Error("Assessment template not found");
    const questionMap = new Map(template.questions.map((q) => [q.id, q] as const));
    const now = tsNow();
    for (const input of args.answers) {
      const question = questionMap.get(input.questionId);
      if (!question) throw new Error("Assessment question not found");
      if (input.notes && input.notes.length > 4000) throw new Error("Answer notes are too long");
      await requireEvidenceDocument(ctx, args.orgId, input.evidenceDocumentId, me);
      const factor =
        input.answer === "yes" ? 1 : input.answer === "partial" ? 0.5 : 0;
      const score = factor * question.weight;
      const existing = await ctx.db
        .query("lcmsAssessmentAnswers")
        .withIndex("by_org_assessment_question", (q) =>
          q
            .eq("orgId", args.orgId)
            .eq("assessmentId", args.id)
            .eq("questionId", input.questionId)
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          prompt: question.prompt,
          weight: question.weight,
          answer: input.answer,
          score,
          maxScore: question.weight,
          notes: input.notes?.trim() || undefined,
          evidenceDocumentId: input.evidenceDocumentId,
          answeredBy: me._id,
          answeredAt: now,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("lcmsAssessmentAnswers", {
          orgId: args.orgId,
          assessmentId: args.id,
          questionId: input.questionId,
          prompt: question.prompt,
          weight: question.weight,
          answer: input.answer,
          score,
          maxScore: question.weight,
          notes: input.notes?.trim() || undefined,
          evidenceDocumentId: input.evidenceDocumentId,
          answeredBy: me._id,
          answeredAt: now,
          createdAt: now,
          updatedAt: now,
        });
      }
    }
    const allAnswers = await ctx.db
      .query("lcmsAssessmentAnswers")
      .withIndex("by_org_assessment", (q) =>
        q.eq("orgId", args.orgId).eq("assessmentId", args.id)
      )
      .collect();
    const answeredCount = new Set(allAnswers.map((answer) => answer.questionId)).size;
    await ctx.db.patch(args.id, {
      answeredCount,
      status: assessment.status === "draft" && answeredCount > 0 ? "in_progress" : assessment.status,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "assessment",
      args.id,
      "assessment.answered",
      me._id,
      { answeredCount: assessment.answeredCount },
      { answeredCount, questions: args.answers.map((answer) => answer.questionId) }
    );
    return { answeredCount };
  },
});

export const submitAssessment = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAssessments"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const assessment = await ctx.db.get(args.id);
    if (!assessment || assessment.orgId !== args.orgId) throw new Error("Assessment not found");
    if (assessment.status === "completed" || assessment.status === "reviewed") {
      return {
        score: assessment.score ?? 0,
        maxScore: assessment.maxScore ?? 0,
        percentage: assessment.percentage ?? 0,
        riskBand: assessment.riskBand ?? "red",
        alreadySubmitted: true,
      };
    }
    const answers = await ctx.db
      .query("lcmsAssessmentAnswers")
      .withIndex("by_org_assessment", (q) =>
        q.eq("orgId", args.orgId).eq("assessmentId", args.id)
      )
      .collect();
    const counted = answers.filter((answer) => answer.answer !== "not_applicable");
    if (counted.length === 0) throw new Error("Answer at least one question before submitting");
    const score = counted.reduce((total, answer) => total + answer.score, 0);
    const maxScore = counted.reduce((total, answer) => total + answer.weight, 0);
    const percentage = maxScore > 0 ? Math.round((score / maxScore) * 100) : 0;
    const riskBand = percentage >= 80 ? "green" : percentage >= 50 ? "amber" : "red";
    const now = tsNow();
    await ctx.db.patch(args.id, {
      status: "completed",
      score,
      maxScore,
      percentage,
      riskBand,
      answeredCount: answers.length,
      completedAt: now,
      updatedAt: now,
    });
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "assessment",
      args.id,
      "assessment.submitted",
      me._id,
      { status: assessment.status, percentage: assessment.percentage ?? null },
      { status: "completed", score, maxScore, percentage, riskBand }
    );
    return { score, maxScore, percentage, riskBand, alreadySubmitted: false };
  },
});

export const createActionsFromAssessment = mutation({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    id: v.id("lcmsAssessments"),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    const assessment = await ctx.db.get(args.id);
    if (!assessment || assessment.orgId !== args.orgId) throw new Error("Assessment not found");
    if (assessment.status !== "completed" && assessment.status !== "reviewed") {
      throw new Error("Submit the assessment before creating corrective actions");
    }
    const [template, answers] = await Promise.all([
      ctx.db.get(assessment.templateId),
      ctx.db
        .query("lcmsAssessmentAnswers")
        .withIndex("by_org_assessment", (q) =>
          q.eq("orgId", args.orgId).eq("assessmentId", args.id)
        )
        .collect(),
    ]);
    if (!template || template.orgId !== args.orgId) throw new Error("Assessment template not found");
    const questionMap = new Map(template.questions.map((q) => [q.id, q] as const));
    const weak = answers.filter(
      (answer) => !answer.actionId && (answer.answer === "no" || answer.answer === "partial")
    );
    if (weak.length === 0) return { created: 0 };
    const today = new Date().toISOString().slice(0, 10);
    const dueDate =
      assessment.dueDate && assessment.dueDate >= today ? assessment.dueDate : undefined;
    let created = 0;
    for (const answer of weak) {
      const question = questionMap.get(answer.questionId);
      const now = tsNow();
      const actionId = await ctx.db.insert("lcmsActions", {
        orgId: args.orgId,
        obligationId: assessment.obligationId,
        title: `Address self-assessment gap: ${answer.prompt}`.slice(0, 200),
        description:
          answer.notes?.trim() ||
          question?.correctiveAction ||
          "Correct the gap identified in the compliance self-assessment.",
        ownerPersonId: assessment.ownerPersonId,
        priority: answer.answer === "no" ? "high" : "normal",
        actionType: "corrective",
        source: "Self-assessment",
        evidenceRequired: answer.answer === "no",
        dueDate,
        status: "open",
        createdBy: me._id,
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.patch(answer._id, { actionId, updatedAt: now });
      await recordLcmsHistory(
        ctx,
        args.orgId,
        "action",
        actionId,
        "action.created_from_assessment",
        me._id,
        undefined,
        { assessmentId: args.id, questionId: answer.questionId, answer: answer.answer }
      );
      created += 1;
    }
    await recordLcmsHistory(
      ctx,
      args.orgId,
      "assessment",
      args.id,
      "assessment.actions_created",
      me._id,
      undefined,
      { created }
    );
    return { created };
  },
});
