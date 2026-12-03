import { HttpError } from "./auth";

function text(value: unknown, field: string, max: number, required = false): string | undefined {
  if (value == null || value === "") {
    if (required) throw new HttpError(400, `${field} is required`);
    return undefined;
  }
  if (typeof value !== "string") throw new HttpError(400, `${field} must be text`);
  const trimmed = value.trim();
  if (required && !trimmed) throw new HttpError(400, `${field} is required`);
  if (trimmed.length > max) throw new HttpError(400, `${field} must be ${max} characters or fewer`);
  return trimmed || undefined;
}

function date(value: unknown, field: string): string | undefined {
  if (value == null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${field} must be a valid YYYY-MM-DD date`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `${field} must be a valid YYYY-MM-DD date`);
  }
  return value;
}

export function validateRiskConfigBody(body: Record<string, unknown>): void {
  text(body.name, "name", 120, true);
  const scaleMin = Number(body.scaleMin);
  const scaleMax = Number(body.scaleMax);
  if (!Number.isInteger(scaleMin) || !Number.isInteger(scaleMax)) {
    throw new HttpError(400, "Risk scale must use whole numbers");
  }
  const size = scaleMax - scaleMin + 1;
  if (scaleMin < 0 || scaleMax > 10 || size < 3 || size > 10) {
    throw new HttpError(400, "Risk scale must contain between 3 and 10 points");
  }
  const likelihood = body.likelihoodLabels;
  const impact = body.impactLabels;
  if (!Array.isArray(likelihood) || !Array.isArray(impact)) {
    throw new HttpError(400, "Risk labels are required");
  }
  if (likelihood.length !== size || impact.length !== size) {
    throw new HttpError(400, "Risk labels must match the number of scale points");
  }
  for (const label of [...likelihood, ...impact]) {
    if (typeof label !== "string" || !label.trim() || label.length > 80) {
      throw new HttpError(400, "Risk labels must be 1–80 characters");
    }
  }
  const greenMax = Number(body.greenMax);
  const amberMax = Number(body.amberMax);
  if (!Number.isInteger(greenMax) || !Number.isInteger(amberMax)) {
    throw new HttpError(400, "Risk thresholds must use whole numbers");
  }
  if (greenMax < 1 || amberMax <= greenMax || amberMax > size * size) {
    throw new HttpError(400, "Risk thresholds must be ordered within the matrix score range");
  }
  if (body.active !== undefined && typeof body.active !== "boolean") {
    throw new HttpError(400, "active must be true or false");
  }
}

export function validateTemplateBody(body: Record<string, unknown>): void {
  text(body.name, "name", 120, true);
  text(body.description, "description", 2000);
  text(body.category, "category", 120);
  if (body.questions === undefined) return;
  if (!Array.isArray(body.questions)) throw new HttpError(400, "questions must be an array");
  if (body.questions.length > 100) throw new HttpError(400, "A template can contain at most 100 questions");
  const ids = new Set<string>();
  for (const [index, raw] of body.questions.entries()) {
    if (!raw || typeof raw !== "object") throw new HttpError(400, `Question ${index + 1} is invalid`);
    const question = raw as Record<string, unknown>;
    const id = text(question.id, `Question ${index + 1} id`, 80, true)!;
    if (ids.has(id)) throw new HttpError(400, "Question IDs must be unique");
    ids.add(id);
    text(question.prompt, `Question ${index + 1} prompt`, 500, true);
    text(question.guidance, `Question ${index + 1} guidance`, 1000);
    text(question.correctiveAction, `Question ${index + 1} corrective action`, 500);
    const weight = Number(question.weight ?? 1);
    if (!Number.isInteger(weight) || weight < 1 || weight > 5) {
      throw new HttpError(400, "Question weights must be between 1 and 5");
    }
  }
}

export function validateAssessmentBody(body: Record<string, unknown>): void {
  text(body.title, "title", 200, true);
  text(body.period, "period", 40, true);
  if (body.templateId !== undefined) text(body.templateId, "templateId", 128, true);
  if (body.departmentId !== undefined) text(body.departmentId, "departmentId", 128);
  if (body.ownerPersonId !== undefined) text(body.ownerPersonId, "ownerPersonId", 128);
  if (body.obligationId !== undefined) text(body.obligationId, "obligationId", 128);
  date(body.dueDate, "dueDate");
}

export function validateAnswersBody(body: Record<string, unknown>): void {
  if (!Array.isArray(body.answers)) throw new HttpError(400, "answers must be an array");
  if (body.answers.length > 100) throw new HttpError(400, "Too many answers in one request");
  for (const [index, raw] of body.answers.entries()) {
    if (!raw || typeof raw !== "object") throw new HttpError(400, `Answer ${index + 1} is invalid`);
    const answer = raw as Record<string, unknown>;
    text(answer.questionId, `Answer ${index + 1} questionId`, 80, true);
    if (!["yes", "partial", "no", "not_applicable"].includes(String(answer.answer))) {
      throw new HttpError(400, `Answer ${index + 1} has an invalid value`);
    }
    text(answer.notes, `Answer ${index + 1} notes`, 4000);
    if (answer.evidenceDocumentId !== undefined) {
      text(answer.evidenceDocumentId, `Answer ${index + 1} evidenceDocumentId`, 128);
    }
  }
}
