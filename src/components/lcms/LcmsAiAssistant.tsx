"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, api } from "@/components/ui";
import { EmptyState, LoadingSkeleton } from "@/components/lcms/LcmsWidgets";

type Mode = "policy" | "obligations" | "brief";

interface PolicyResult {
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

interface ObligationSuggestion {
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
  selected?: boolean;
}

interface ExtractionResult {
  extractionId: string;
  kind: "policy" | "obligations";
  model: string;
  result: PolicyResult | { obligations: ObligationSuggestion[] };
  warnings?: string[];
}

interface Brief {
  headline: string;
  summary: string;
  priorities: Array<{ title: string; reason: string; action: string; tab: string }>;
}

interface RecentExtraction {
  _id: string;
  kind: string;
  status: string;
  inputType: string;
  fileName: string | null;
  confidence: number | null;
  warnings: string[];
  createdAt: number;
  appliedAt: number | null;
}

interface DocumentRow {
  _id: string;
  title: string;
  type: string;
  fileCount: number;
}

const POLICY_EMPTY: PolicyResult = {
  title: "",
  code: "",
  category: "",
  effectiveDate: "",
  nextReviewDate: "",
  summary: "",
  content: "",
  confidence: 0,
  warnings: [],
};

const FREQUENCIES = ["one_off", "monthly", "quarterly", "annual", "biennial", "continuous"];

function label(value: string) {
  return value.replace(/_/g, " ");
}

export default function LcmsAiAssistant() {
  const [mode, setMode] = useState<Mode>("policy");
  const [status, setStatus] = useState<{ enabled: boolean; model: string } | null>(null);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [sourceType, setSourceType] = useState<"text" | "document">("text");
  const [text, setText] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [extraction, setExtraction] = useState<ExtractionResult | null>(null);
  const [policy, setPolicy] = useState<PolicyResult>(POLICY_EMPTY);
  const [obligations, setObligations] = useState<ObligationSuggestion[]>([]);
  const [brief, setBrief] = useState<Brief | null>(null);
  const [briefing, setBriefing] = useState(false);
  const [recent, setRecent] = useState<RecentExtraction[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("mode");
    if (requested === "policy" || requested === "obligations" || requested === "brief") {
      setMode(requested);
    }
  }, []);

  useEffect(() => {
    Promise.allSettled([
      api<{ enabled: boolean; model: string }>("/api/lcms/ai/status"),
      api<{ rows: DocumentRow[] }>("/api/lcms/documents"),
      api<{ rows: RecentExtraction[] }>("/api/lcms/ai/extractions?limit=8"),
    ]).then(([statusResult, documentResult, recentResult]) => {
      if (statusResult.status === "fulfilled") setStatus(statusResult.value);
      if (documentResult.status === "fulfilled") {
        setDocuments(documentResult.value.rows.filter((row) => row.fileCount > 0));
      }
      if (recentResult.status === "fulfilled") setRecent(recentResult.value.rows);
      setLoading(false);
    });
  }, []);

  const enabled = status?.enabled ?? false;
  const selectedObligations = useMemo(
    () => obligations.filter((row) => row.selected !== false),
    [obligations]
  );

  function chooseMode(next: Mode) {
    setMode(next);
    setExtraction(null);
    setError(null);
    setNotice(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("mode", next);
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* ignore */
    }
  }

  async function extract() {
    setExtracting(true);
    setError(null);
    setNotice(null);
    try {
      if (sourceType === "text" && text.trim().length < 40) {
        throw new Error("Paste at least a paragraph of policy or regulation text.");
      }
      if (sourceType === "document" && !documentId) {
        throw new Error("Choose a document with a supported file.");
      }
      const result = await api<ExtractionResult>("/api/lcms/ai/extract", {
        method: "POST",
        json: {
          kind: mode === "policy" ? "policy" : "obligations",
          ...(sourceType === "text" ? { text } : { documentId }),
        },
      });
      setExtraction(result);
      if (result.kind === "policy") {
        const policyResult = result.result as PolicyResult;
        setPolicy({ ...policyResult, warnings: result.warnings ?? policyResult.warnings });
      } else {
        const rows = (result.result as { obligations: ObligationSuggestion[] }).obligations;
        setObligations(rows.map((row) => ({ ...row, selected: true })));
      }
      setNotice(
        result.kind === "policy"
          ? "Policy extracted. Review and edit the fields before creating it."
          : `${(result.result as { obligations: ObligationSuggestion[] }).obligations.length} obligation(s) extracted. Review before importing.`
      );
      await refreshRecent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read this source with AI");
    } finally {
      setExtracting(false);
    }
  }

  async function refreshRecent() {
    try {
      const result = await api<{ rows: RecentExtraction[] }>("/api/lcms/ai/extractions?limit=8");
      setRecent(result.rows);
    } catch {
      /* non-critical */
    }
  }

  async function applyPolicy() {
    if (!extraction) return;
    setApplying(true);
    setError(null);
    setNotice(null);
    try {
      if (!policy.title.trim() || policy.content.trim().length < 20) {
        throw new Error("Add a title and policy content before importing.");
      }
      await api("/api/lcms/ai/apply-policy", {
        method: "POST",
        json: {
          extractionId: extraction.extractionId,
          title: policy.title,
          code: policy.code || undefined,
          category: policy.category || undefined,
          effectiveDate: policy.effectiveDate || undefined,
          nextReviewDate: policy.nextReviewDate || undefined,
          content: policy.content,
        },
      });
      setNotice(`Policy "${policy.title}" created as a draft. Open Policies to review or publish it.`);
      setExtraction(null);
      setPolicy(POLICY_EMPTY);
      await refreshRecent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the policy");
    } finally {
      setApplying(false);
    }
  }

  async function applyObligations() {
    if (!extraction) return;
    setApplying(true);
    setError(null);
    setNotice(null);
    try {
      if (selectedObligations.length === 0) {
        throw new Error("Select at least one obligation to import.");
      }
      const result = await api<{ created: number }>("/api/lcms/ai/apply-obligations", {
        method: "POST",
        json: {
          extractionId: extraction.extractionId,
          obligations: selectedObligations.map((row) => ({
            requirement: row.requirement,
            description: row.description || undefined,
            obligationCode: row.obligationCode || undefined,
            legalSource: row.legalSource || undefined,
            jurisdiction: row.jurisdiction || undefined,
            regulator: row.regulator || undefined,
            obligationType: row.obligationType || undefined,
            applicability: row.applicability || undefined,
            scope: row.scope || undefined,
            controlDescription: row.controlDescription || undefined,
            evidenceRequired: row.evidenceRequired || undefined,
            frequency: row.frequency,
            likelihood: row.likelihood ?? undefined,
            impact: row.impact ?? undefined,
          })),
        },
      });
      setNotice(`${result.created} obligation(s) added to the register. Open Obligations & risk to review them.`);
      setExtraction(null);
      setObligations([]);
      await refreshRecent();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not import the obligations");
    } finally {
      setApplying(false);
    }
  }

  async function generateBrief() {
    setBriefing(true);
    setError(null);
    try {
      const result = await api<{ brief: Brief }>("/api/lcms/ai/insights", { method: "POST" });
      setBrief(result.brief);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate the compliance brief");
    } finally {
      setBriefing(false);
    }
  }

  function updateObligation(index: number, patch: Partial<ObligationSuggestion>) {
    setObligations((current) =>
      current.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row))
    );
  }

  if (loading) return <LoadingSkeleton />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">AI compliance assistant</h2>
          <p className="max-w-3xl text-sm text-slate-500">
            Turn policy documents, regulations and rough notes into reviewed LCMS records. AI
            suggestions are never applied automatically.
          </p>
        </div>
        <span className={`badge ${enabled ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
          {enabled ? `AI ready · ${status?.model}` : "AI not configured"}
        </span>
      </div>

      {!enabled && (
        <Alert kind="error">
          AI is not configured on this deployment. Add <code>DEEPSEEK_API_KEY</code> (or the CRM AI
          key) to the Vercel environment, then redeploy.
        </Alert>
      )}
      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      <div className="flex flex-wrap gap-2">
        {[
          { key: "policy", label: "Import a policy" },
          { key: "obligations", label: "Extract obligations" },
          { key: "brief", label: "AI compliance brief" },
        ].map((item) => (
          <button
            key={item.key}
            type="button"
            className={mode === item.key ? "btn-primary" : "btn-secondary"}
            onClick={() => chooseMode(item.key as Mode)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {mode === "brief" ? (
        <section className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">What should we focus on?</h3>
              <p className="text-xs text-slate-500">
                AI reads the current dashboard aggregates and suggests practical internal priorities.
              </p>
            </div>
            <button type="button" className="btn-primary" onClick={generateBrief} disabled={briefing || !enabled}>
              {briefing ? "Thinking…" : "Generate brief"}
            </button>
          </div>
          {!brief ? (
            <div className="mt-5">
              <EmptyState
                title="No brief generated yet"
                description="Generate a short list of priorities from overdue, red-risk, expiring and unassigned items."
              />
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div>
                <h4 className="text-base font-semibold text-slate-900">{brief.headline}</h4>
                <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">
                  {brief.summary}
                </p>
              </div>
              <ol className="space-y-3">
                {brief.priorities.map((priority, index) => (
                  <li key={`${priority.title}-${index}`} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-800">
                        {index + 1}. {priority.title}
                      </p>
                      <a className="btn-secondary btn-xs" href={`/lcms?tab=${priority.tab}`}>
                        Open
                      </a>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">{priority.reason}</p>
                    <p className="mt-2 text-sm text-slate-700">{priority.action}</p>
                  </li>
                ))}
              </ol>
              <p className="text-xs text-slate-500">
                AI output is a prioritisation aid, not legal advice. Verify every item before acting.
              </p>
            </div>
          )}
        </section>
      ) : (
        <>
          <section className="card p-5">
            <h3 className="text-sm font-semibold text-slate-900">
              {mode === "policy" ? "Policy source" : "Regulation or policy source"}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Paste text for the quickest result, or choose a PDF/TXT document already stored in LCMS.
              Text is sent to the configured AI provider; do not paste passwords or unnecessary
              personal data.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                className={sourceType === "text" ? "btn-primary btn-xs" : "btn-secondary btn-xs"}
                onClick={() => setSourceType("text")}
              >
                Paste text
              </button>
              <button
                type="button"
                className={sourceType === "document" ? "btn-primary btn-xs" : "btn-secondary btn-xs"}
                onClick={() => setSourceType("document")}
              >
                Use an LCMS document
              </button>
            </div>

            {sourceType === "text" ? (
              <label className="mt-3 block">
                <span className="label">Policy or regulation text</span>
                <textarea
                  className="input min-h-48"
                  rows={10}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Paste the policy, regulation, act or rough notes here…"
                />
              </label>
            ) : (
              <label className="mt-3 block">
                <span className="label">Document</span>
                <select className="input" value={documentId} onChange={(e) => setDocumentId(e.target.value)}>
                  <option value="">Select a PDF or text document</option>
                  {documents.map((document) => (
                    <option key={document._id} value={document._id}>
                      {document.title} · {document.type}
                    </option>
                  ))}
                </select>
                {documents.length === 0 && (
                  <span className="mt-1 block text-xs text-amber-700">
                    No readable documents found. Upload a PDF or text file in Documents first, or paste
                    the text.
                  </span>
                )}
              </label>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-500">
                AI may make mistakes. Review every field before creating records.
              </p>
              <button
                type="button"
                className="btn-primary"
                onClick={extract}
                disabled={extracting || !enabled}
              >
                {extracting ? "Reading with AI…" : mode === "policy" ? "Extract policy" : "Extract obligations"}
              </button>
            </div>
          </section>

          {extraction?.kind === "policy" && (
            <section className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Review the extracted policy</h3>
                  <p className="text-xs text-slate-500">
                    Confidence {Math.round((policy.confidence || 0) * 100)}%. Edit anything that is
                    wrong or missing.
                  </p>
                </div>
                <span className="badge bg-indigo-50 text-indigo-700">Draft import</span>
              </div>
              {(policy.warnings ?? []).length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  {policy.warnings.map((warning) => (
                    <p key={warning}>• {warning}</p>
                  ))}
                </div>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <label>
                  <span className="label">Title *</span>
                  <input className="input" value={policy.title} onChange={(e) => setPolicy({ ...policy, title: e.target.value })} />
                </label>
                <label>
                  <span className="label">Code</span>
                  <input className="input" value={policy.code} onChange={(e) => setPolicy({ ...policy, code: e.target.value })} />
                </label>
                <label>
                  <span className="label">Category</span>
                  <input className="input" value={policy.category} onChange={(e) => setPolicy({ ...policy, category: e.target.value })} />
                </label>
                <label>
                  <span className="label">Effective date</span>
                  <input type="date" className="input" value={policy.effectiveDate} onChange={(e) => setPolicy({ ...policy, effectiveDate: e.target.value })} />
                </label>
                <label>
                  <span className="label">Next review</span>
                  <input type="date" className="input" value={policy.nextReviewDate} onChange={(e) => setPolicy({ ...policy, nextReviewDate: e.target.value })} />
                </label>
              </div>
              <label>
                <span className="label">Summary</span>
                <textarea className="input" rows={3} value={policy.summary} onChange={(e) => setPolicy({ ...policy, summary: e.target.value })} />
              </label>
              <label>
                <span className="label">Policy content *</span>
                <textarea className="input" rows={14} value={policy.content} onChange={(e) => setPolicy({ ...policy, content: e.target.value })} />
              </label>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setExtraction(null);
                    setPolicy(POLICY_EMPTY);
                  }}
                >
                  Discard
                </button>
                <button type="button" className="btn-primary" onClick={applyPolicy} disabled={applying}>
                  {applying ? "Creating…" : "Create draft policy"}
                </button>
              </div>
            </section>
          )}

          {extraction?.kind === "obligations" && (
            <section className="card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">Review extracted obligations</h3>
                  <p className="text-xs text-slate-500">
                    {selectedObligations.length} of {obligations.length} selected. Edit or deselect items
                    before importing.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn-secondary btn-xs"
                  onClick={() =>
                    setObligations((current) =>
                      current.map((row) => ({ ...row, selected: selectedObligations.length !== current.length }))
                    )
                  }
                >
                  {selectedObligations.length === obligations.length ? "Deselect all" : "Select all"}
                </button>
              </div>
              {(extraction.warnings ?? []).length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  {(extraction.warnings ?? []).map((warning) => (
                    <p key={warning}>• {warning}</p>
                  ))}
                </div>
              )}
              <div className="space-y-3">
                {obligations.map((row, index) => (
                  <section
                    key={`${row.obligationCode}-${index}`}
                    className={`rounded-lg border p-4 ${
                      row.selected === false ? "border-slate-100 bg-slate-50 opacity-60" : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-4 w-4 accent-indigo-600"
                        checked={row.selected !== false}
                        onChange={(e) => updateObligation(index, { selected: e.target.checked })}
                        aria-label={`Include obligation ${index + 1}`}
                      />
                      <div className="min-w-0 flex-1 space-y-3">
                        <input
                          className="input"
                          value={row.requirement}
                          onChange={(e) => updateObligation(index, { requirement: e.target.value })}
                        />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <label>
                            <span className="label">Legal source</span>
                            <input className="input" value={row.legalSource} onChange={(e) => updateObligation(index, { legalSource: e.target.value })} />
                          </label>
                          <label>
                            <span className="label">Regulator</span>
                            <input className="input" value={row.regulator} onChange={(e) => updateObligation(index, { regulator: e.target.value })} />
                          </label>
                          <label>
                            <span className="label">Jurisdiction</span>
                            <input className="input" value={row.jurisdiction} onChange={(e) => updateObligation(index, { jurisdiction: e.target.value })} />
                          </label>
                          <label>
                            <span className="label">Frequency</span>
                            <select
                              className="input"
                              value={row.frequency}
                              onChange={(e) => updateObligation(index, { frequency: e.target.value })}
                            >
                              {FREQUENCIES.map((frequency) => (
                                <option key={frequency} value={frequency}>
                                  {label(frequency)}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label>
                            <span className="label">Likelihood (1–5)</span>
                            <input
                              type="number"
                              min={1}
                              max={5}
                              className="input"
                              value={row.likelihood ?? ""}
                              onChange={(e) => updateObligation(index, { likelihood: e.target.value ? Number(e.target.value) : null })}
                            />
                          </label>
                          <label>
                            <span className="label">Impact (1–5)</span>
                            <input
                              type="number"
                              min={1}
                              max={5}
                              className="input"
                              value={row.impact ?? ""}
                              onChange={(e) => updateObligation(index, { impact: e.target.value ? Number(e.target.value) : null })}
                            />
                          </label>
                        </div>
                        <label>
                          <span className="label">Evidence required</span>
                          <input className="input" value={row.evidenceRequired} onChange={(e) => updateObligation(index, { evidenceRequired: e.target.value })} />
                        </label>
                        <p className="text-xs text-slate-500">
                          AI confidence {Math.round((row.confidence || 0) * 100)}%
                        </p>
                      </div>
                    </div>
                  </section>
                ))}
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setExtraction(null);
                    setObligations([]);
                  }}
                >
                  Discard
                </button>
                <button type="button" className="btn-primary" onClick={applyObligations} disabled={applying}>
                  {applying ? "Importing…" : `Import ${selectedObligations.length} obligation(s)`}
                </button>
              </div>
            </section>
          )}
        </>
      )}

      <section className="card p-5">
        <h3 className="text-sm font-semibold text-slate-900">Recent AI imports</h3>
        <p className="mt-1 text-xs text-slate-500">
          Every AI extraction is stored for traceability. Nothing is applied without your review.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base w-full min-w-[640px]">
            <thead>
              <tr>
                <th>When</th>
                <th>Type</th>
                <th>Source</th>
                <th>Confidence</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {recent.length === 0 && (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-sm text-slate-500">
                    No AI imports yet.
                  </td>
                </tr>
              )}
              {recent.map((row) => (
                <tr key={row._id}>
                  <td className="whitespace-nowrap text-xs text-slate-600">
                    {new Date(row.createdAt).toLocaleString("en-GB")}
                  </td>
                  <td className="text-sm capitalize text-slate-700">{row.kind}</td>
                  <td className="text-sm text-slate-600">{row.fileName || "Pasted text"}</td>
                  <td className="text-sm text-slate-600">
                    {row.confidence == null ? "—" : `${Math.round(row.confidence * 100)}%`}
                  </td>
                  <td className="text-sm capitalize text-slate-600">{row.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
