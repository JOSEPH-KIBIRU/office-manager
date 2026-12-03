"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface DetailItem {
  _id: string;
  requirement: string;
  description: string | null;
  category: string | null;
  frequency: string;
  dueDate: string | null;
  status: string;
  ownerName: string | null;
  departmentName: string | null;
  obligationCode: string | null;
  legalSource: string | null;
  jurisdiction: string | null;
  regulator: string | null;
  obligationType: string | null;
  applicability: string | null;
  scope: string | null;
  controlDescription: string | null;
  evidenceRequired: string | null;
  sourceUrl: string | null;
  effectiveDate: string | null;
  lastReviewedAt: number | null;
}

interface EvidenceRow {
  _id: string;
  documentTitle: string | null;
  evidenceType: string | null;
  status: string;
  notes: string | null;
}
interface ResponsibilityRow {
  _id: string;
  personName: string | null;
  departmentName: string | null;
  role: string;
}
interface ActionRow {
  _id: string;
  obligationId: string | null;
  title: string;
  priority: string | null;
  dueDate: string | null;
  status: string;
}
interface HistoryRow {
  _id: string;
  action: string;
  changedByName: string | null;
  changedAt: number;
}
interface RiskAssessmentRow {
  _id: string;
  likelihood: number;
  impact: number;
  score: number;
  band: string;
  assessedByName: string | null;
  assessedAt: number;
  configName: string | null;
  configSnapshot: { version?: number } | null;
}

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  approver: "Approver",
  reviewer: "Reviewer",
  evidence_custodian: "Evidence custodian",
};

function Detail({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div>
      <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-1 text-sm text-slate-800">{value || "—"}</dd>
    </div>
  );
}

export default function LcmsObligationDetail({
  item,
  onClose,
}: {
  item: DetailItem;
  onClose: () => void;
}) {
  const [evidence, setEvidence] = useState<EvidenceRow[]>([]);
  const [responsibilities, setResponsibilities] = useState<ResponsibilityRow[]>([]);
  const [actions, setActions] = useState<ActionRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [riskHistory, setRiskHistory] = useState<RiskAssessmentRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = `entityType=obligation&entityId=${encodeURIComponent(item._id)}`;
    Promise.allSettled([
      api<{ rows: EvidenceRow[] }>(`/api/lcms/evidence?${query}`),
      api<{ rows: ResponsibilityRow[] }>(`/api/lcms/responsibilities?${query}`),
      api<{ rows: HistoryRow[] }>(`/api/lcms/history?${query}&limit=50`),
      api<{ rows: ActionRow[] }>("/api/lcms/actions"),
      api<{ rows: RiskAssessmentRow[] }>(
        `/api/lcms/risk-assessments?complianceItemId=${encodeURIComponent(item._id)}`
      ),
    ]).then(([e, r, h, a, risk]) => {
      if (e.status === "fulfilled") setEvidence(e.value.rows);
      if (r.status === "fulfilled") setResponsibilities(r.value.rows);
      if (h.status === "fulfilled") setHistory(h.value.rows);
      if (a.status === "fulfilled") {
        setActions(a.value.rows.filter((row) => row.obligationId === item._id));
      }
      if (risk.status === "fulfilled") setRiskHistory(risk.value.rows);
      const failure = [e, r, h].find((result) => result.status === "rejected");
      if (failure && failure.status === "rejected") {
        const reason = failure.reason;
        setError(reason instanceof Error ? reason.message : "Could not load all linked records");
      }
    });
  }, [item._id]);

  return (
    <Modal title={item.requirement} onClose={onClose} size="xl">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={item.status} />
          {item.obligationCode && <span className="badge bg-slate-100 text-slate-700">{item.obligationCode}</span>}
          {item.category && <span className="badge bg-indigo-50 text-indigo-700">{item.category}</span>}
        </div>

        {error && <Alert kind="error">{error}</Alert>}

        <dl className="grid gap-4 sm:grid-cols-2">
          <Detail label="Legal source" value={item.legalSource} />
          <Detail label="Jurisdiction" value={item.jurisdiction} />
          <Detail label="Regulator" value={item.regulator} />
          <Detail label="Obligation type" value={item.obligationType} />
          <Detail label="Applicability" value={item.applicability} />
          <Detail label="Scope" value={item.scope} />
          <Detail label="Owner" value={item.ownerName || item.departmentName} />
          <Detail label="Frequency" value={item.frequency.replace("_", " ")} />
          <Detail label="Due date" value={item.dueDate} />
          <Detail label="Effective date" value={item.effectiveDate} />
          <Detail
            label="Last reviewed"
            value={item.lastReviewedAt ? new Date(item.lastReviewedAt).toLocaleDateString("en-GB") : null}
          />
          <Detail label="Evidence required" value={item.evidenceRequired} />
        </dl>

        {item.description && (
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Description</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{item.description}</p>
          </div>
        )}
        {item.controlDescription && (
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Control description</h3>
            <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{item.controlDescription}</p>
          </div>
        )}
        {item.sourceUrl && (
          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noreferrer noopener"
            className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
          >
            Open legal source ↗
          </a>
        )}

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Linked actions</h3>
          {actions.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No actions linked to this obligation.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {actions.map((action) => (
                <li key={action._id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{action.title}</p>
                    <p className="text-xs capitalize text-slate-500">
                      {action.priority || "normal"} priority · due {action.dueDate || "—"}
                    </p>
                  </div>
                  <StatusBadge status={action.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Evidence</h3>
          {evidence.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">
              No evidence linked. Use the Evidence tab to link a document.
            </p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {evidence.map((row) => (
                <li key={row._id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">{row.documentTitle || "Document"}</p>
                    <p className="text-xs text-slate-500">{row.evidenceType || "Evidence"}</p>
                  </div>
                  <StatusBadge status={row.status} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Responsibilities</h3>
          {responsibilities.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No responsibilities assigned.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {responsibilities.map((row) => (
                <li key={row._id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <p className="text-sm text-slate-800">{row.personName || row.departmentName || "—"}</p>
                  <span className="badge bg-slate-100 text-slate-700">
                    {ROLE_LABELS[row.role] || row.role}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Risk assessment history</h3>
          {riskHistory.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No risk assessments recorded.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {riskHistory.slice(0, 8).map((row) => (
                <li key={row._id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                  <div>
                    <p className="text-sm font-medium text-slate-800">
                      {row.likelihood} × {row.impact} = {row.score}
                    </p>
                    <p className="text-xs text-slate-500">
                      {new Date(row.assessedAt).toLocaleString("en-GB")}
                      {row.assessedByName ? ` · ${row.assessedByName}` : ""}
                      {row.configSnapshot?.version ? ` · config v${row.configSnapshot.version}` : ""}
                    </p>
                  </div>
                  <span
                    className={`badge ${
                      row.band === "red"
                        ? "bg-red-100 text-red-700"
                        : row.band === "amber"
                          ? "bg-amber-100 text-amber-700"
                          : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {row.band}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section>
          <h3 className="text-sm font-semibold text-slate-900">Recent history</h3>
          {history.length === 0 ? (
            <p className="mt-2 text-sm text-slate-500">No history recorded.</p>
          ) : (
            <ul className="mt-2 space-y-1 text-sm text-slate-600">
              {history.slice(0, 10).map((row) => (
                <li key={row._id}>
                  <span className="font-medium text-slate-800">{row.action}</span>
                  {" · "}
                  {new Date(row.changedAt).toLocaleString("en-GB")}
                  {row.changedByName ? ` · ${row.changedByName}` : ""}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </Modal>
  );
}
