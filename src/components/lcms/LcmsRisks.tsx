"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";
import LcmsObligationDetail from "@/components/lcms/LcmsObligationDetail";

interface Item {
  _id: string;
  requirement: string;
  description: string | null;
  category: string | null;
  frequency: string;
  dueDate: string | null;
  status: string;
  likelihood: number | null;
  impact: number | null;
  score: number | null;
  band: string | null;
  ownerName: string | null;
  departmentName: string | null;
  assessmentCount: number;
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
interface Person { _id: string; name: string }
interface Dept { _id: string; name: string }

const EMPTY = {
  requirement: "",
  description: "",
  category: "",
  frequency: "annual",
  dueDate: "",
  status: "not_assessed",
  likelihood: "",
  impact: "",
  ownerPersonId: "",
  departmentId: "",
  obligationCode: "",
  legalSource: "",
  jurisdiction: "",
  regulator: "",
  obligationType: "",
  applicability: "",
  scope: "",
  controlDescription: "",
  evidenceRequired: "",
  sourceUrl: "",
  effectiveDate: "",
  lastReviewed: "",
};

function bandClass(band: string | null) {
  if (band === "red") return "bg-red-100 text-red-700";
  if (band === "amber") return "bg-amber-100 text-amber-700";
  if (band === "green") return "bg-emerald-100 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

export default function LcmsRisks() {
  const [rows, setRows] = useState<Item[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<Item | "new" | null>(null);
  const [detail, setDetail] = useState<Item | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [i, p, d] = await Promise.all([
        api<{ rows: Item[] }>("/api/lcms/compliance"),
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<{ rows: Dept[] }>("/api/lcms/departments"),
      ]);
      setRows(i.rows);
      setPeople(p.rows);
      setDepartments(d.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the risk register");
    }
  }
  useEffect(() => { load(); }, []);

  function openNew() {
    setForm(EMPTY);
    setModal("new");
  }
  function openEdit(row: Item) {
    setForm({
      requirement: row.requirement,
      description: row.description ?? "",
      category: row.category ?? "",
      frequency: row.frequency,
      dueDate: row.dueDate ?? "",
      status: row.status,
      likelihood: row.likelihood ? String(row.likelihood) : "",
      impact: row.impact ? String(row.impact) : "",
      ownerPersonId: (row as any).ownerPersonId ?? "",
      departmentId: (row as any).departmentId ?? "",
      obligationCode: row.obligationCode ?? "",
      legalSource: row.legalSource ?? "",
      jurisdiction: row.jurisdiction ?? "",
      regulator: row.regulator ?? "",
      obligationType: row.obligationType ?? "",
      applicability: row.applicability ?? "",
      scope: row.scope ?? "",
      controlDescription: row.controlDescription ?? "",
      evidenceRequired: row.evidenceRequired ?? "",
      sourceUrl: row.sourceUrl ?? "",
      effectiveDate: row.effectiveDate ?? "",
      lastReviewed: row.lastReviewedAt ? new Date(row.lastReviewedAt).toISOString().slice(0, 10) : "",
    });
    setModal(row);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      requirement: form.requirement,
      description: form.description || undefined,
      category: form.category || undefined,
      frequency: form.frequency,
      dueDate: form.dueDate || undefined,
      status: form.status,
      likelihood: form.likelihood ? Number(form.likelihood) : undefined,
      impact: form.impact ? Number(form.impact) : undefined,
      ownerPersonId: form.ownerPersonId || undefined,
      departmentId: form.departmentId || undefined,
      obligationCode: form.obligationCode || undefined,
      legalSource: form.legalSource || undefined,
      jurisdiction: form.jurisdiction || undefined,
      regulator: form.regulator || undefined,
      obligationType: form.obligationType || undefined,
      applicability: form.applicability || undefined,
      scope: form.scope || undefined,
      controlDescription: form.controlDescription || undefined,
      evidenceRequired: form.evidenceRequired || undefined,
      sourceUrl: form.sourceUrl || undefined,
      effectiveDate: form.effectiveDate || undefined,
      lastReviewedAt: form.lastReviewed ? new Date(`${form.lastReviewed}T00:00:00Z`).getTime() : undefined,
    };
    try {
      const editing = modal !== "new" ? modal : null;
      await api(`/api/lcms/compliance${editing ? `/${editing._id}` : ""}`, {
        method: editing ? "PATCH" : "POST",
        json: body,
      });
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the compliance item");
    } finally {
      setBusy(false);
    }
  }

  async function assess(row: Item) {
    const likelihood = Number(window.prompt("Likelihood (1–5)", String(row.likelihood ?? 3)) ?? 0);
    const impact = Number(window.prompt("Impact (1–5)", String(row.impact ?? 3)) ?? 0);
    if (likelihood < 1 || likelihood > 5 || impact < 1 || impact > 5) return;
    try {
      await api(`/api/lcms/compliance/${row._id}/assess`, {
        method: "POST",
        json: { likelihood, impact },
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the assessment");
    }
  }

  async function remove(row: Item) {
    if (!window.confirm(`Remove ${row.requirement}?`)) return;
    try {
      await api(`/api/lcms/compliance/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the item");
    }
  }

  const counts = {
    red: rows.filter((r) => r.band === "red").length,
    amber: rows.filter((r) => r.band === "amber").length,
    green: rows.filter((r) => r.band === "green").length,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Risk matrix</h2>
          <p className="text-sm text-slate-500">Likelihood × impact across compliance obligations.</p>
        </div>
        <button type="button" className="btn-primary" onClick={openNew}>+ Add obligation</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid grid-cols-3 gap-3">
        {[["Red", counts.red, "bg-red-50 text-red-700"], ["Amber", counts.amber, "bg-amber-50 text-amber-700"], ["Green", counts.green, "bg-emerald-50 text-emerald-700"]].map(([label, count, cls]) => (
          <div key={String(label)} className={`rounded-xl border border-slate-200 p-4 ${cls}`}>
            <p className="text-xs font-semibold uppercase tracking-wide">{label}</p>
            <p className="mt-1 text-2xl font-bold">{count}</p>
          </div>
        ))}
      </div>

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[900px]">
          <thead><tr><th>Obligation</th><th>Frequency</th><th>Due</th><th>Owner</th><th>Risk</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-500">No compliance obligations yet.</td></tr>}
            {rows.map((row) => (
              <tr key={row._id}>
                <td><p className="font-medium text-slate-800">{row.requirement}</p><p className="text-xs text-slate-500">{row.obligationCode ? `${row.obligationCode} · ` : ""}{row.category || "Uncategorised"}{row.legalSource ? ` · ${row.legalSource}` : ""}</p></td>
                <td className="text-sm text-slate-600">{row.frequency.replace("_", " ")}</td>
                <td className="text-sm text-slate-600">{row.dueDate || "—"}</td>
                <td className="text-sm text-slate-600">{row.ownerName || row.departmentName || "—"}</td>
                <td><span className={`badge ${bandClass(row.band)}`}>{row.band ? `${row.band} · ${row.score}` : "Not assessed"}</span></td>
                <td><StatusBadge status={row.status} /></td>
                <td className="whitespace-nowrap text-right">
                  <button type="button" className="btn-secondary btn-xs" onClick={() => setDetail(row)}>View</button>
                  <button type="button" className="btn-secondary btn-xs ml-1" onClick={() => assess(row)}>Assess</button>
                  <button type="button" className="btn-secondary btn-xs ml-1" onClick={() => openEdit(row)}>Edit</button>
                  <button type="button" className="btn-secondary btn-xs ml-1 text-red-600" onClick={() => remove(row)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {detail && <LcmsObligationDetail item={detail} onClose={() => setDetail(null)} />}

      {modal && (
        <Modal title={modal === "new" ? "Add compliance obligation" : "Edit compliance obligation"} onClose={() => setModal(null)} size="lg">
          <form onSubmit={save} className="space-y-4">
            <label><span className="label">Requirement *</span><input className="input" required value={form.requirement} onChange={(e) => setForm({ ...form, requirement: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Category</span><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
              <label><span className="label">Frequency</span>
                <select className="input" value={form.frequency} onChange={(e) => setForm({ ...form, frequency: e.target.value })}>
                  {["one_off", "monthly", "quarterly", "annual", "biennial", "continuous"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}
                </select>
              </label>
              <label><span className="label">Due date</span><input type="date" className="input" value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} /></label>
              <label><span className="label">Status</span>
                <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {["not_assessed", "compliant", "at_risk", "non_compliant"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}
                </select>
              </label>
              <label><span className="label">Likelihood (1–5)</span><input type="number" min="1" max="5" className="input" value={form.likelihood} onChange={(e) => setForm({ ...form, likelihood: e.target.value })} /></label>
              <label><span className="label">Impact (1–5)</span><input type="number" min="1" max="5" className="input" value={form.impact} onChange={(e) => setForm({ ...form, impact: e.target.value })} /></label>
              <label><span className="label">Responsible person</span>
                <select className="input" value={form.ownerPersonId} onChange={(e) => setForm({ ...form, ownerPersonId: e.target.value })}>
                  <option value="">—</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </label>
              <label><span className="label">Department</span>
                <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">—</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </label>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Legal obligation details</p>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <label><span className="label">Obligation code</span><input className="input" value={form.obligationCode} onChange={(e) => setForm({ ...form, obligationCode: e.target.value })} /></label>
                <label><span className="label">Legal source</span><input className="input" value={form.legalSource} onChange={(e) => setForm({ ...form, legalSource: e.target.value })} placeholder="Act, regulation, standard…" /></label>
                <label><span className="label">Jurisdiction</span><input className="input" value={form.jurisdiction} onChange={(e) => setForm({ ...form, jurisdiction: e.target.value })} /></label>
                <label><span className="label">Regulator</span><input className="input" value={form.regulator} onChange={(e) => setForm({ ...form, regulator: e.target.value })} /></label>
                <label><span className="label">Obligation type</span><input className="input" value={form.obligationType} onChange={(e) => setForm({ ...form, obligationType: e.target.value })} /></label>
                <label><span className="label">Applicability</span><input className="input" value={form.applicability} onChange={(e) => setForm({ ...form, applicability: e.target.value })} placeholder="All staff, finance, clinic…" /></label>
                <label><span className="label">Scope</span><input className="input" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })} /></label>
                <label><span className="label">Effective date</span><input type="date" className="input" value={form.effectiveDate} onChange={(e) => setForm({ ...form, effectiveDate: e.target.value })} /></label>
                <label><span className="label">Last reviewed</span><input type="date" className="input" value={form.lastReviewed} onChange={(e) => setForm({ ...form, lastReviewed: e.target.value })} /></label>
                <label><span className="label">Source URL</span><input type="url" className="input" value={form.sourceUrl} onChange={(e) => setForm({ ...form, sourceUrl: e.target.value })} /></label>
              </div>
              <label className="mt-3 block"><span className="label">Control description</span><textarea className="input" rows={2} value={form.controlDescription} onChange={(e) => setForm({ ...form, controlDescription: e.target.value })} /></label>
              <label className="mt-3 block"><span className="label">Evidence required</span><textarea className="input" rows={2} value={form.evidenceRequired} onChange={(e) => setForm({ ...form, evidenceRequired: e.target.value })} /></label>
            </div>
            <label><span className="label">Description</span><textarea className="input" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save"}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
