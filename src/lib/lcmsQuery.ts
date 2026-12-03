import { HttpError } from "./auth";

/** Bounded query-string helpers for LCMS dashboards and reports. */

export function queryString(
  params: URLSearchParams,
  key: string,
  maxLength = 120
): string | undefined {
  const value = params.get(key);
  if (value == null) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > maxLength) {
    throw new HttpError(400, `${key} is too long`);
  }
  return trimmed;
}

export function queryDate(params: URLSearchParams, key: string): string | undefined {
  const value = queryString(params, key, 10);
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `${key} must be a valid YYYY-MM-DD date`);
  }
  const date = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `${key} must be a valid YYYY-MM-DD date`);
  }
  return value;
}

export function queryNumber(
  params: URLSearchParams,
  key: string,
  min: number,
  max: number
): number | undefined {
  const value = params.get(key);
  if (value == null || value.trim() === "") return undefined;
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new HttpError(400, `${key} must be between ${min} and ${max}`);
  }
  return number;
}

export function queryBand(params: URLSearchParams): "green" | "amber" | "red" | undefined {
  const value = params.get("band");
  if (!value) return undefined;
  if (value !== "green" && value !== "amber" && value !== "red") {
    throw new HttpError(400, "band must be green, amber or red");
  }
  return value;
}

export function queryEnum<T extends string>(
  params: URLSearchParams,
  key: string,
  allowed: readonly T[]
): T | undefined {
  const value = params.get(key);
  if (!value) return undefined;
  if (!allowed.includes(value as T)) {
    throw new HttpError(400, `${key} is not supported`);
  }
  return value as T;
}
