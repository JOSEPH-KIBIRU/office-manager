"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";
import { EmptyState, RiskBadge } from "@/components/lcms/LcmsWidgets";

interface TemplateQuestion {
  id: string;
  prompt: string;
  guidance?: string;
  weight: number;
  correctiveAction?: string;
}
interface Template {
  _id: string;
  name: string;
  description: string | null;
  category: string | null;
  version: number;
  active: boolean;
  questions: TemplateQuestion[];
  questionCount: number;
}
interface AssessmentRow {
  _id: string;
  templateId: string;
  templateName: string | null;
  title: string;
  period: string;
  status: string;
  ownerName: string | null;
  dueDate: string | null;
  questionCount: number;
  answeredCount: number;
  progress: number;
  score: number | null;
  maxScore: number | null;
  percentage: number | null;
  riskBand: string | null;
  completedAt: number | null;
  createdAt: number;
}
interface AssessmentDetail {
  assessment: AssessmentRow & {
    ownerPersonId: string | null;
    departmentId: string | null;
    obligationId: string | null;
    obligationText: string | null;
    departmentName: string | null;
  };
  template: Template;
  answers: AnswerRow[];
}
interface AnswerRow {
  _id: string;
  questionId: string;
  prompt: string;
  weight: number;
  answer: string;
  score: number;
  maxScore: number;
  notes: string | null;
  evidenceDocumentId: string | null;
  actionId: string | null;
}
interface Person { _id: string; name: string }
interface DocumentRow { _id: string; title: string }
interface ObligationRow { _id: string; requirement: string }

interface DraftAnswer {
  answer: string;
  notes: string;
  evidenceDocumentId: string;
}

const ANSWERS = [
  { value: "yes", label: "Yes" },
  { value: "partial", label: "Partial" },
  { value: "no", label: "No" },
  { value: "not_applicable", label: "N/A" },
];

function currentPeriod() {
  const now = new Date();
  return `${now.getFullYear()}-Q${Math.floor(now.getMonth() / 3) + 1}`;
}

export default function LcmsAssessments() {
  const [templates, setTemplates] = useState<Template[]>([]);
  const [assessments, setAssessments] = useState<AssessmentRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [obligations, setObligations] = useState<ObligationRow[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [newOpen, setNewOpen] = useState(false);
  const [detail, setDetail] = useState<AssessmentDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [answers, setAnswers] = useState<Record<string, DraftAnswer>>({});
  const [busy, setBusy] = useState(false);
  const [newForm, setNewForm] = useState({
    templateId: "",
    title: "",
    period: currentPeriod(),
    ownerPersonId: "",
    obligationId: "",
    dueDate: "",
  });

  async function load() {
    setLoading(true);
    try {
      const [templateResult, assessmentResult] = await Promise.all([
        api<{ rows: Template[] }>("/api/lcms/assessments/templates"),
        api<{ rows: AssessmentRow[] }>("/api/lcms/assessments"),
      ]);
      setTemplates(templateResult.rows);
      setAssessments(assessmentResult.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load self-assessments");
    } finally {
      setLoading(false);
    }
    Promise.allSettled([
      api<{ rows: Person[] }>("/api/lcms/people"),
      api<{ rows: ObligationRow[] }>("/api/lcms/compliance"),
      api<{ rows: DocumentRow[] }>("/api/lcms/documents"),
    ]).then(([personResult, obligationResult, documentResult]) => {
      if (personResult.status === "fulfilled") setPeople(personResult.value.rows);
      if (obligationResult.status === "fulfilled") setObligations(obligationResult.value.rows);
      if (documentResult.status === "fulfilled") setDocuments(documentResult.value.rows);
    });
  }
  useEffect(() => {
    load();
  }, []);

  async function seedTemplate() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/lcms/assessments/templates/seed", { method: "POST" });
      await load();
      setNotice("Starter self-assessment template created.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the starter template");
    } finally {
      setBusy(false);
    }
  }

  function openNew() {
    const template = templates[0];
    setNewForm({
      templateId: template?._id ?? "",
      title: template ? `${template.name} — ${currentPeriod()}` : "",
      period: currentPeriod(),
      ownerPersonId: "",
      obligationId: "",
      dueDate: "",
    });
    setNewOpen(true);
  }

  async function createAssessment(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { id } = await api<{ id: string }>("/api/lcms/assessments", {
        method: "POST",
        json: {
          templateId: newForm.templateId,
          title: newForm.title,
          period: newForm.period,
          ownerPersonId: newForm.ownerPersonId || undefined,
          obligationId: newForm.obligationId || undefined,
          dueDate: newForm.dueDate || undefined,
        },
      });
      setNewOpen(false);
      await load();
      await openAssessment(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the assessment");
    } finally {
      setBusy(false);
    }
  }

  async function openAssessment(id: string) {
    setDetailLoading(true);
    setError(null);
    try {
      const result = await api<AssessmentDetail>(`/api/lcms/assessments/${id}`);
      setDetail(result);
      const draft: Record<string, DraftAnswer> = {};
      for (const question of result.template.questions) {
        draft[question.id] = { answer: "", notes: "", evidenceDocumentId: "" };
      }
      for (const answer of result.answers) {
        draft[answer.questionId] = {
          answer: answer.answer,
          notes: answer.notes ?? "",
          evidenceDocumentId: answer.evidenceDocumentId ?? "",
        };
      }
      setAnswers(draft);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the assessment");
    } finally {
      setDetailLoading(false);
    }
  }

  async function reloadDetail() {
    if (!detail) return;
    await openAssessment(detail.assessment._id);
    await load();
  }

  function updateAnswer(questionId: string, patch: Partial<DraftAnswer>) {
    setAnswers((current) => ({
      ...current,
      [questionId]: { ...current[questionId], ...patch },
    }));
  }

  function answerPayload() {
    return Object.entries(answers)
      .filter(([, value]) => value.answer)
      .map(([questionId, value]) => ({
        questionId,
        answer: value.answer,
        notes: value.notes || undefined,
        evidenceDocumentId: value.evidenceDocumentId || undefined,
      }));
  }

  async function saveProgress() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = answerPayload();
      if (payload.length === 0) throw new Error("Answer at least one question before saving");
      await api(`/api/lcms/assessments/${detail.assessment._id}/answers`, {
        method: "POST",
        json: { answers: payload },
      });
      setNotice("Progress saved.");
      await reloadDetail();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save assessment progress");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = answerPayload();
      if (payload.length === 0) throw new Error("Answer at least one question before submitting");
      await api(`/api/lcms/assessments/${detail.assessment._id}/answers`, {
        method: "POST",
        json: { answers: payload },
      });
      const result = await api<{ percentage: number; riskBand: string }>(
        `/api/lcms/assessments/${detail.assessment._id}/submit`,
        { method: "POST" }
      );
      setNotice(`Assessment submitted: ${result.percentage}% (${result.riskBand} band).`);
      await reloadDetail();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not submit the assessment");
    } finally {
      setBusy(false);
    }
  }

  async function createActions() {
    if (!detail) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ created: number }>(
        `/api/lcms/assessments/${detail.assessment._id}/actions`,
        { method: "POST" }
      );
      setNotice(
        result.created === 0
          ? "No new corrective actions were needed."
          : `${result.created} corrective action(s) created.`
      );
      await reloadDetail();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create corrective actions");
    } finally {
      setBusy(false);
    }
  }

  const completed = detail
    ? detail.assessment.status === "completed" || detail.assessment.status === "reviewed"
    : false;
  const draftAnswerCount = Object.values(answers).filter((answer) => answer.answer).length;
  const weakAnswers = useMemo(
    () =>
      (detail?.answers ?? []).filter(
        (answer) => !answer.actionId && (answer.answer === "no" || answer.answer === "partial")
      ),
    [detail]
  );
  const selectedTemplate = templates.find((template) => template._id === newForm.templateId);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance self-assessment</h2>
          <p className="text-sm text-slate-500">
            Run a structured assessment, score answers against the template, and turn gaps into
            tracked corrective actions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {templates.length === 0 && (
            <button type="button" className="btn-secondary" onClick={seedTemplate} disabled={busy}>
              Create starter template
            </button>
          )}
          <button type="button" className="btn-primary" onClick={openNew} disabled={templates.length === 0}>
            + New assessment
          </button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      {loading ? (
        <p className="text-sm text-slate-500">Loading self-assessments…</p>
      ) : assessments.length === 0 ? (
        <EmptyState
          title="No self-assessments yet"
          description={
            templates.length === 0
              ? "Create the starter template, then start your first assessment."
              : "Start an assessment to measure compliance maturity and generate corrective actions."
          }
          action={
            templates.length === 0 ? (
              <button type="button" className="btn-primary" onClick={seedTemplate} disabled={busy}>
                Create starter template
              </button>
            ) : (
              <button type="button" className="btn-primary" onClick={openNew}>
                + New assessment
              </button>
            )
          }
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base w-full min-w-[920px]">
            <thead>
              <tr>
                <th>Assessment</th>
                <th>Period</th>
                <th>Owner</th>
                <th>Progress</th>
                <th>Score</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {assessments.map((assessment) => (
                <tr key={assessment._id}>
                  <td>
                    <p className="font-medium text-slate-800">{assessment.title}</p>
                    <p className="text-xs text-slate-500">{assessment.templateName || "Template"}</p>
                  </td>
                  <td className="text-sm text-slate-600">{assessment.period}</td>
                  <td className="text-sm text-slate-600">{assessment.ownerName || "—"}</td>
                  <td className="text-sm text-slate-600">
                    {assessment.answeredCount}/{assessment.questionCount} ({assessment.progress}%)
                  </td>
                  <td className="text-sm text-slate-600">
                    {assessment.percentage != null ? (
                      <span className="inline-flex items-center gap-2">
                        {assessment.percentage}%
                        <RiskBadge band={assessment.riskBand} />
                      </span>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td><StatusBadge status={assessment.status} /></td>
                  <td className="whitespace-nowrap text-right">
                    <button
                      type="button"
                      className="btn-secondary btn-xs"
                      onClick={() => openAssessment(assessment._id)}
                    >
                      {assessment.status === "completed" || assessment.status === "reviewed"
                        ? "View results"
                        : "Continue"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {newOpen && (
        <Modal title="New compliance self-assessment" onClose={() => setNewOpen(false)}>
          <form onSubmit={createAssessment} className="space-y-3">
            <label>
              <span className="label">Template *</span>
              <select
                className="input"
                required
                value={newForm.templateId}
                onChange={(e) => {
                  const template = templates.find((item) => item._id === e.target.value);
                  setNewForm({
                    ...newForm,
                    templateId: e.target.value,
                    title: template ? `${template.name} — ${newForm.period}` : newForm.title,
                  });
                }}
              >
                <option value="">Select template</option>
                {templates.map((template) => (
                  <option key={template._id} value={template._id}>
                    {template.name} (v{template.version})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Title *</span>
              <input
                className="input"
                required
                value={newForm.title}
                onChange={(e) => setNewForm({ ...newForm, title: e.target.value })}
              />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="label">Period *</span>
                <input
                  className="input"
                  required
                  value={newForm.period}
                  onChange={(e) => setNewForm({ ...newForm, period: e.target.value })}
                  placeholder="2026-Q4"
                />
              </label>
              <label>
                <span className="label">Due date</span>
                <input
                  type="date"
                  className="input"
                  value={newForm.dueDate}
                  onChange={(e) => setNewForm({ ...newForm, dueDate: e.target.value })}
                />
              </label>
              <label>
                <span className="label">Owner</span>
                <select
                  className="input"
                  value={newForm.ownerPersonId}
                  onChange={(e) => setNewForm({ ...newForm, ownerPersonId: e.target.value })}
                >
                  <option value="">—</option>
                  {people.map((person) => (
                    <option key={person._id} value={person._id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span className="label">Linked obligation</span>
                <select
                  className="input"
                  value={newForm.obligationId}
                  onChange={(e) => setNewForm({ ...newForm, obligationId: e.target.value })}
                >
                  <option value="">—</option>
                  {obligations.map((obligation) => (
                    <option key={obligation._id} value={obligation._id}>
                      {obligation.requirement}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {selectedTemplate?.description && (
              <p className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
                {selectedTemplate.description}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setNewOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="btn-primary" disabled={busy}>
                Create assessment
              </button>
            </div>
          </form>
        </Modal>
      )}

      {detailLoading && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 text-sm text-white">
          Loading assessment…
        </div>
      )}

      {detail && (
        <Modal
          title={detail.assessment.title}
          onClose={() => {
            setDetail(null);
            setAnswers({});
          }}
          size="xl"
        >
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 p-4">
              <div>
                <p className="text-sm font-medium text-slate-800">
                  {detail.assessment.period} · {detail.template.name} v{detail.template.version}
                </p>
                <p className="text-xs text-slate-500">
                  {detail.assessment.ownerName || "No owner"}
                  {detail.assessment.dueDate ? ` · due ${detail.assessment.dueDate}` : ""}
                  {detail.assessment.obligationText ? ` · ${detail.assessment.obligationText}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <StatusBadge status={detail.assessment.status} />
                {completed && (
                  <RiskBadge
                    band={detail.assessment.riskBand}
                    score={detail.assessment.percentage ?? undefined}
                  />
                )}
              </div>
            </div>

            {completed && (
              <div className="rounded-lg border border-slate-200 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">Assessment result</p>
                    <p className="text-xs text-slate-500">
                      {detail.assessment.score ?? 0} of {detail.assessment.maxScore ?? 0} weighted
                      points · {detail.assessment.percentage ?? 0}% compliance
                    </p>
                  </div>
                  {weakAnswers.length > 0 && (
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={createActions}
                      disabled={busy}
                    >
                      Create {weakAnswers.length} corrective action(s)
                    </button>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>
                {completed ? "Completed answers are locked." : `${draftAnswerCount} of ${detail.template.questions.length} answered`}
              </span>
              {!completed && (
                <span>{Math.round((draftAnswerCount / detail.template.questions.length) * 100)}% complete</span>
              )}
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all"
                style={{
                  width: `${Math.round((draftAnswerCount / Math.max(1, detail.template.questions.length)) * 100)}%`,
                }}
              />
            </div>

            <div className="space-y-4">
              {detail.template.questions.map((question) => {
                const draft = answers[question.id] ?? { answer: "", notes: "", evidenceDocumentId: "" };
                const saved = detail.answers.find((answer) => answer.questionId === question.id);
                return (
                  <section key={question.id} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="max-w-2xl">
                        <p className="text-sm font-medium text-slate-800">{question.prompt}</p>
                        {question.guidance && (
                          <p className="mt-1 text-xs leading-relaxed text-slate-500">{question.guidance}</p>
                        )}
                      </div>
                      <span className="badge bg-slate-100 text-slate-600">Weight {question.weight}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-3">
                      {ANSWERS.map((option) => (
                        <label
                          key={option.value}
                          className={`inline-flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${
                            draft.answer === option.value
                              ? "border-indigo-300 bg-indigo-50 text-indigo-800"
                              : "border-slate-200 text-slate-600 hover:bg-slate-50"
                          }`}
                        >
                          <input
                            type="radio"
                            name={`answer-${question.id}`}
                            value={option.value}
                            checked={draft.answer === option.value}
                            disabled={completed}
                            onChange={() => updateAnswer(question.id, { answer: option.value })}
                            className="h-4 w-4 accent-indigo-600"
                          />
                          {option.label}
                        </label>
                      ))}
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <label>
                        <span className="label">Notes</span>
                        <textarea
                          className="input"
                          rows={2}
                          disabled={completed}
                          value={draft.notes}
                          onChange={(e) => updateAnswer(question.id, { notes: e.target.value })}
                        />
                      </label>
                      <label>
                        <span className="label">Evidence document</span>
                        <select
                          className="input"
                          disabled={completed}
                          value={draft.evidenceDocumentId}
                          onChange={(e) =>
                            updateAnswer(question.id, { evidenceDocumentId: e.target.value })
                          }
                        >
                          <option value="">—</option>
                          {documents.map((document) => (
                            <option key={document._id} value={document._id}>
                              {document.title}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                    {saved?.actionId && (
                      <p className="mt-2 text-xs text-emerald-700">
                        A corrective action has been created for this gap.
                      </p>
                    )}
                  </section>
                );
              })}
            </div>

            <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                className="btn-secondary"
                onClick={() => {
                  setDetail(null);
                  setAnswers({});
                }}
              >
                Close
              </button>
              {!completed && (
                <>
                  <button type="button" className="btn-secondary" onClick={saveProgress} disabled={busy}>
                    Save progress
                  </button>
                  <button type="button" className="btn-primary" onClick={submit} disabled={busy}>
                    Submit assessment
                  </button>
                </>
              )}
              {completed && weakAnswers.length > 0 && (
                <button type="button" className="btn-primary" onClick={createActions} disabled={busy}>
                  Create corrective actions
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
