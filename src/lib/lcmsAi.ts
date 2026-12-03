import "server-only";
import OpenAI from "openai";

const DEFAULT_MODEL =
  process.env.CRM_AI_MODEL || process.env.DEEPSEEK_MODEL || "deepseek-v4-flash";
const BASE_URL = process.env.CRM_AI_BASE_URL || "https://api.deepseek.com";
const API_KEY = process.env.CRM_AI_API_KEY || process.env.DEEPSEEK_API_KEY;
const MAX_INPUT = 60_000;

export function lcmsAiEnabled(): boolean {
  return Boolean(API_KEY);
}

export function lcmsAiModel(): string {
  return DEFAULT_MODEL;
}

function client(): OpenAI | null {
  if (!API_KEY) return null;
  return new OpenAI({ apiKey: API_KEY, baseURL: BASE_URL });
}

function clean(value: unknown, max = 500): string {
  return String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function multiline(value: unknown, max = 60_000): string {
  return String(value ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim()
    .slice(0, max);
}

function dateValue(value: unknown): string {
  const text = clean(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return "";
  const parsed = new Date(`${text}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text ? "" : text;
}

function confidence(value: unknown, fallback = 0.5): number {
  const n = Number(value);
  return Number.isFinite(n) ? Math.max(0, Math.min(1, n)) : fallback;
}

function parseJson(raw: string): Record<string, unknown> | null {
  let text = raw.trim().replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  text = text.slice(start, end + 1);
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
}

async function callJson(
  system: string,
  user: string,
  maxTokens = 4_000
): Promise<Record<string, unknown> | null> {
  const api = client();
  if (!api) throw new Error("AI is not configured. Ask your provider to add DEEPSEEK_API_KEY.");
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("AI request timed out")), 45_000)
  );
  try {
    const completion = await Promise.race([
      api.chat.completions.create({
        model: DEFAULT_MODEL,
        temperature: 0.2,
        max_tokens: maxTokens,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
      }),
      timeout,
    ]);
    const content = completion.choices[0]?.message?.content;
    return content ? parseJson(content) : null;
  } catch (error) {
    if (error instanceof Error && error.message.includes("not configured")) throw error;
    if (error instanceof Error && error.message.includes("timed out")) throw error;
    throw new Error("The AI service could not complete this request. Please try again.");
  }
}

export interface PolicyExtraction {
  title: string;
  code: string;
  category: string;
  effectiveDate: string;
  nextReviewDate: string;
  summary: string;
  content: string;
  confidence: number;
  warnings: string[];
}

const POLICY_SYSTEM = `You are a senior compliance policy analyst.
Extract policy details from the supplied document or notes and return ONLY valid JSON:
{
  "title": string,
  "code": string,
  "category": string,
  "effectiveDate": "YYYY-MM-DD or empty string",
  "nextReviewDate": "YYYY-MM-DD or empty string",
  "summary": string,
  "content": string,
  "confidence": number 0-1,
  "warnings": string[]
}

Rules:
- Do not invent facts, dates, legal citations or approvals. Leave fields empty when the source does not support them.
- "content" must be a clean, formal policy draft in plain text. Use numbered section headings on their own lines. Do not use Markdown, bullets with symbols, tables or emoji.
- Preserve the source meaning. Do not add obligations or requirements that are not in the source.
- If the source is not a policy, still return the best possible title and summary, and add a warning.
- Keep "summary" under 1200 characters.`;

export async function extractPolicy(input: {
  text: string;
  fileName?: string | null;
}): Promise<{ extraction: PolicyExtraction; model: string }> {
  const source = multiline(input.text, MAX_INPUT);
  if (source.length < 40) throw new Error("Provide more policy text for the AI to read.");
  const json = await callJson(
    POLICY_SYSTEM,
    `Source file: ${input.fileName || "pasted text"}\n\nSOURCE:\n${source}`,
    6_000
  );
  if (!json) throw new Error("The AI did not return a valid policy. Please try again.");
  const warnings = Array.isArray(json.warnings)
    ? json.warnings.map((warning) => clean(warning, 300)).filter(Boolean).slice(0, 10)
    : [];
  const content = multiline(json.content, 60_000);
  if (!clean(json.title) || content.length < 20) {
    throw new Error("The AI could not identify a policy in this source. Add more detail and try again.");
  }
  return {
    extraction: {
      title: clean(json.title, 200),
      code: clean(json.code, 80),
      category: clean(json.category, 120),
      effectiveDate: dateValue(json.effectiveDate),
      nextReviewDate: dateValue(json.nextReviewDate),
      summary: clean(json.summary, 1200),
      content,
      confidence: confidence(json.confidence, 0.6),
      warnings,
    },
    model: DEFAULT_MODEL,
  };
}

export interface ObligationSuggestion {
  requirement: string;
  description: string;
  obligationCode: string;
  legalSource: string;
  jurisdiction: string;
  regulator: string;
  obligationType: string;
  applicability: string;
  scope: string;
  controlDescription: string;
  evidenceRequired: string;
  frequency: string;
  likelihood: number | null;
  impact: number | null;
  confidence: number;
}

const OBLIGATION_SYSTEM = `You are a compliance analyst extracting legal obligations from a policy or regulation.
Return ONLY valid JSON:
{
  "obligations": [{
    "requirement": string,
    "description": string,
    "obligationCode": string,
    "legalSource": string,
    "jurisdiction": string,
    "regulator": string,
    "obligationType": string,
    "applicability": string,
    "scope": string,
    "controlDescription": string,
    "evidenceRequired": string,
    "frequency": "one_off" | "monthly" | "quarterly" | "annual" | "biennial" | "continuous",
    "likelihood": number 1-5 or null,
    "impact": number 1-5 or null,
    "confidence": number 0-1
  }],
  "warnings": string[]
}

Rules:
- Extract only obligations explicitly supported by the source. Do not invent legal sources, regulators, dates or duties.
- Use concise, auditable requirement statements.
- Prefer "continuous" for ongoing duties where no period is stated.
- Return at most 20 obligations.
- If the source contains no clear obligations, return an empty list and a warning.`;

export async function extractObligations(input: {
  text: string;
  fileName?: string | null;
}): Promise<{ obligations: ObligationSuggestion[]; warnings: string[]; model: string }> {
  const source = multiline(input.text, MAX_INPUT);
  if (source.length < 40) throw new Error("Provide more source text for the AI to read.");
  const json = await callJson(
    OBLIGATION_SYSTEM,
    `Source file: ${input.fileName || "pasted text"}\n\nSOURCE:\n${source}`,
    4_000
  );
  if (!json) throw new Error("The AI did not return valid obligations. Please try again.");
  const allowedFrequency = new Set([
    "one_off",
    "monthly",
    "quarterly",
    "annual",
    "biennial",
    "continuous",
  ]);
  const rows = Array.isArray(json.obligations) ? json.obligations : [];
  const obligations: ObligationSuggestion[] = rows
    .map((raw: any) => {
      const likelihood = raw?.likelihood == null ? null : Number(raw.likelihood);
      const impact = raw?.impact == null ? null : Number(raw.impact);
      return {
        requirement: clean(raw?.requirement, 300),
        description: clean(raw?.description, 4000),
        obligationCode: clean(raw?.obligationCode, 80),
        legalSource: clean(raw?.legalSource, 300),
        jurisdiction: clean(raw?.jurisdiction, 120),
        regulator: clean(raw?.regulator, 200),
        obligationType: clean(raw?.obligationType, 120),
        applicability: clean(raw?.applicability, 300),
        scope: clean(raw?.scope, 1000),
        controlDescription: clean(raw?.controlDescription, 4000),
        evidenceRequired: clean(raw?.evidenceRequired, 4000),
        frequency: allowedFrequency.has(String(raw?.frequency))
          ? String(raw?.frequency)
          : "annual",
        likelihood:
          likelihood == null || !Number.isFinite(likelihood)
            ? null
            : Math.min(5, Math.max(1, Math.round(likelihood))),
        impact:
          impact == null || !Number.isFinite(impact)
            ? null
            : Math.min(5, Math.max(1, Math.round(impact))),
        confidence: confidence(raw?.confidence, 0.6),
      };
    })
    .filter((row) => row.requirement.length > 0)
    .slice(0, 20);
  const warnings = Array.isArray(json.warnings)
    ? json.warnings.map((warning: unknown) => clean(warning, 300)).filter(Boolean).slice(0, 10)
    : [];
  if (obligations.length === 0 && warnings.length === 0) {
    warnings.push("No clear obligations were found in this source.");
  }
  return { obligations, warnings, model: DEFAULT_MODEL };
}

export interface ComplianceBrief {
  headline: string;
  summary: string;
  priorities: Array<{ title: string; reason: string; action: string; tab: string }>;
}

const BRIEF_SYSTEM = `You are a compliance director reviewing a company's live compliance dashboard.
Return ONLY valid JSON:
{
  "headline": string,
  "summary": string,
  "priorities": [{"title": string, "reason": string, "action": string, "tab": string}]
}

Rules:
- Use only the supplied dashboard data. Do not invent records, dates or legal requirements.
- Be concise and practical. Prioritise overdue, red-risk, expiring and unassigned items.
- Return 3 to 5 priorities.
- "tab" must be one of: risks, licences, policies, audits, assessments, evidence.
- Do not give legal advice; phrase actions as internal compliance steps.`;

export async function generateComplianceBrief(context: unknown): Promise<ComplianceBrief> {
  const json = await callJson(
    BRIEF_SYSTEM,
    `Dashboard data:\n${JSON.stringify(context).slice(0, 12_000)}`,
    1_500
  );
  if (!json) throw new Error("The AI did not return a compliance brief. Please try again.");
  const allowedTabs = new Set(["risks", "licences", "policies", "audits", "assessments", "evidence"]);
  const priorities = Array.isArray(json.priorities)
    ? json.priorities
        .map((raw: any) => ({
          title: clean(raw?.title, 160),
          reason: clean(raw?.reason, 500),
          action: clean(raw?.action, 500),
          tab: allowedTabs.has(String(raw?.tab)) ? String(raw?.tab) : "risks",
        }))
        .filter((row) => row.title && row.action)
        .slice(0, 5)
    : [];
  return {
    headline: clean(json.headline, 200) || "Compliance priorities",
    summary: clean(json.summary, 1500),
    priorities,
  };
}
