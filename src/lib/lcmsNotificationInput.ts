import { HttpError } from "./auth";

const ENTITY_TYPES = new Set([
  "all",
  "licence",
  "policy",
  "obligation",
  "action",
  "finding",
  "audit",
]);
const CHANNELS = new Set(["email", "sms", "in_app"]);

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

export function validateNotificationRuleBody(body: Record<string, unknown>): void {
  text(body.name, "name", 120, true);
  if (!ENTITY_TYPES.has(String(body.entityType))) throw new HttpError(400, "Invalid entity type");
  const leadDays = Number(body.leadDays);
  const escalateAfterDays = Number(body.escalateAfterDays);
  if (!Number.isInteger(leadDays) || leadDays < 1 || leadDays > 365) {
    throw new HttpError(400, "Lead days must be between 1 and 365");
  }
  if (!Number.isInteger(escalateAfterDays) || escalateAfterDays < 0 || escalateAfterDays > 180) {
    throw new HttpError(400, "Escalation days must be between 0 and 180");
  }
  if (!Array.isArray(body.channels) || body.channels.length === 0) {
    throw new HttpError(400, "Choose at least one channel");
  }
  if (!body.channels.every((channel) => CHANNELS.has(String(channel)))) {
    throw new HttpError(400, "Invalid notification channel");
  }
  for (const field of ["recipientRoles", "escalationRoles"]) {
    if (!Array.isArray(body[field])) throw new HttpError(400, `${field} must be an array`);
    if ((body[field] as unknown[]).length > 20) throw new HttpError(400, `${field} has too many entries`);
    for (const role of body[field] as unknown[]) {
      if (typeof role !== "string" || role.length > 40) {
        throw new HttpError(400, `${field} contains an invalid role`);
      }
    }
  }
  for (const field of ["recipientPersonIds", "escalationPersonIds"]) {
    if (!Array.isArray(body[field])) throw new HttpError(400, `${field} must be an array`);
    if ((body[field] as unknown[]).length > 50) throw new HttpError(400, `${field} has too many entries`);
  }
  if (body.active !== undefined && typeof body.active !== "boolean") {
    throw new HttpError(400, "active must be true or false");
  }
}

export function validateTestChannels(body: Record<string, unknown>): string[] {
  if (body.channels == null) return ["email"];
  if (!Array.isArray(body.channels)) throw new HttpError(400, "channels must be an array");
  const channels = body.channels.map(String).filter((channel) => channel === "email" || channel === "sms");
  if (channels.length > 2) throw new HttpError(400, "Choose email, SMS or both");
  return channels;
}
