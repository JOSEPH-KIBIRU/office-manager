import { HttpError } from "./auth";

const FREQUENCIES = new Set([
  "one_off",
  "monthly",
  "quarterly",
  "annual",
  "biennial",
  "continuous",
]);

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

export function validateExtractBody(body: Record<string, unknown>): void {
  if (body.kind !== "policy" && body.kind !== "obligations") {
    throw new HttpError(400, "kind must be policy or obligations");
  }
  const hasText = typeof body.text === "string" && body.text.trim().length > 0;
  const hasDocument = typeof body.documentId === "string" && body.documentId.trim().length > 0;
  if (!hasText && !hasDocument) {
    throw new HttpError(400, "Paste text or choose an LCMS document");
  }
  if (hasText && String(body.text).length > 60_000) {
    throw new HttpError(400, "Source text must be 60,000 characters or fewer");
  }
  if (hasDocument && String(body.documentId).length > 128) {
    throw new HttpError(400, "Invalid document");
  }
}

export function validateApplyPolicyBody(body: Record<string, unknown>): void {
  text(body.extractionId, "extractionId", 128, true);
  text(body.title, "title", 200, true);
  text(body.code, "code", 80);
  text(body.category, "category", 120);
  text(body.content, "content", 60_000, true);
  date(body.effectiveDate, "effectiveDate");
  date(body.nextReviewDate, "nextReviewDate");
}

export function validateApplyObligationsBody(body: Record<string, unknown>): void {
  text(body.extractionId, "extractionId", 128, true);
  if (!Array.isArray(body.obligations) || body.obligations.length === 0) {
    throw new HttpError(400, "Select at least one obligation");
  }
  if (body.obligations.length > 20) {
    throw new HttpError(400, "Import at most 20 obligations at a time");
  }
  for (const [index, raw] of body.obligations.entries()) {
    if (!raw || typeof raw !== "object") throw new HttpError(400, `Obligation ${index + 1} is invalid`);
    const row = raw as Record<string, unknown>;
    text(row.requirement, `Obligation ${index + 1} requirement`, 300, true);
    text(row.description, `Obligation ${index + 1} description`, 4000);
    text(row.obligationCode, `Obligation ${index + 1} code`, 80);
    text(row.legalSource, `Obligation ${index + 1} legal source`, 300);
    text(row.jurisdiction, `Obligation ${index + 1} jurisdiction`, 120);
    text(row.regulator, `Obligation ${index + 1} regulator`, 200);
    text(row.obligationType, `Obligation ${index + 1} type`, 120);
    text(row.applicability, `Obligation ${index + 1} applicability`, 300);
    text(row.scope, `Obligation ${index + 1} scope`, 1000);
    text(row.controlDescription, `Obligation ${index + 1} control`, 4000);
    text(row.evidenceRequired, `Obligation ${index + 1} evidence`, 4000);
    if (row.frequency != null && !FREQUENCIES.has(String(row.frequency))) {
      throw new HttpError(400, `Obligation ${index + 1} has an invalid frequency`);
    }
    for (const field of ["likelihood", "impact"]) {
      if (row[field] == null || row[field] === "") continue;
      const number = Number(row[field]);
      if (!Number.isInteger(number) || number < 1 || number > 5) {
        throw new HttpError(400, `Obligation ${index + 1} ${field} must be between 1 and 5`);
      }
    }
  }
}

export function validateExtractionIdBody(body: Record<string, unknown>): void {
  text(body.extractionId, "extractionId", 128, true);
}
