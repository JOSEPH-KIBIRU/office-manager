import { HttpError } from "./auth";

const TEXT_LIMITS: Record<string, number> = {
  title: 200,
  authority: 200,
  licenceNumber: 120,
  category: 120,
  notes: 4000,
  content: 100000,
  changeNote: 1000,
  description: 4000,
  requirement: 300,
  finding: 4000,
  scope: 1000,
  auditorName: 200,
  overallRating: 120,
  code: 80,
  name: 160,
  email: 254,
  phone: 40,
  fileName: 255,
  fileKey: 512,
};

const DATE_FIELDS = new Set([
  "issueDate",
  "expiryDate",
  "renewalDate",
  "dueDate",
  "nextReviewDate",
  "startDate",
  "endDate",
  "reviewDate",
  "date",
]);

const RISK_FIELDS = new Set(["likelihood", "impact", "riskLikelihood", "riskImpact"]);

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/**
 * Shared bounds for LCMS JSON bodies. Convex validates types/enums; this layer
 * prevents oversized strings, malformed dates and out-of-range risk values
 * before they reach the database or notification pipeline.
 */
export function validateLcmsBody(
  resource: string,
  body: Record<string, unknown>
): void {
  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    const value = body[field];
    if (typeof value !== "string") continue;
    if (value.length > max) {
      throw new HttpError(400, `${field} must be ${max} characters or fewer`);
    }
  }

  for (const field of DATE_FIELDS) {
    const value = body[field];
    if (value == null || value === "") continue;
    if (typeof value !== "string" || !validDate(value)) {
      throw new HttpError(400, `${field} must be a valid YYYY-MM-DD date`);
    }
  }

  for (const field of RISK_FIELDS) {
    const value = body[field];
    if (value == null || value === "") continue;
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1 || n > 5) {
      throw new HttpError(400, `${field} must be between 1 and 5`);
    }
  }

  if (body.reminderDays != null && body.reminderDays !== "") {
    const n = Number(body.reminderDays);
    if (!Number.isFinite(n) || n < 1 || n > 365) {
      throw new HttpError(400, "reminderDays must be between 1 and 365");
    }
  }

  if (resource === "people" && typeof body.email === "string" && body.email.trim()) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email.trim())) {
      throw new HttpError(400, "Please enter a valid email address");
    }
  }
}
