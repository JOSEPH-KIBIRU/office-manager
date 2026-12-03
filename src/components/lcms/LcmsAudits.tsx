"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface Audit {
  _id: string;
  title: string;
  auditType: string;
  scope: string | null;
  auditorName: string | null;
  startDate: string;
  endDate: string | null;
  status: string;
  overallRating: string | null;
  findingCount: number;
  openFindings: number;
  openActions: number;
}
interface Finding {
  _id: string;
  auditId: string;
  auditTitle: string | null;
  finding: string;
  severity: string;
  dueDate: string | null;
  status: string;
  ownerName: string | null;
}
interface Action {
  _id: string;
  findingId: string | null;
  findingText: string | null;
  obligationId: string | null;
  obligationText: string | null;
  title: string;
  dueDate: string | null;
  status: string;
  priority: string | null;
  actionType: string | null;
  source: string | null;
  evidenceRequired: boolean | null;
  ownerName: string | null;
}
interface Person { _id: string; name: string }
interface ObligationOption { _id: string; requirement: string }

export default function LcmsAudits() {
  const [audits, setAudits] = useState<Audit[]>([]);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [actions, setActions] = useState<Action[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [obligations, setObligations] = useState<ObligationOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<"audit" | "finding" | "action" | null>(null);
  const [busy, setBusy] = useState(false);

  const [auditForm, setAuditForm] = useState({ title: "", auditType: "internal", scope: "", auditorName: "", startDate: "", endDate: "", status: "planned", overallRating: "" });
  const [findingForm, setFindingForm] = useState({ auditId: "", finding: "", severity: "medium", dueDate: "", ownerPersonId: "", status: "open" });
  const [actionForm, setActionForm] = useState({
    findingId: "",
    obligationId: "",
    title: "",
    dueDate: "",
    ownerPersonId: "",
    status: "open",
    priority: "normal",
    actionType: "",
    source: "",
    evidenceRequired: false,
  });

  async function load() {
    try {
      const [a, f, ac, p] = await Promise.all([
        api<{ rows: Audit[] }>("/api/lcms/audits"),
        api<{ rows: Finding[] }>("/api/lcms/findings"),
        api<{ rows: Action[] }>("/api/lcms/actions"),
        api<{ rows: Person[] }>("/api/lcms/people"),
      ]);
      setAudits(a.rows);
      setFindings(f.rows);
      setActions(ac.rows);
      setPeople(p.rows);
      try {
        const o = await api<{ rows: ObligationOption[] }>("/api/lcms/compliance");
        setObligations(o.rows);
      } catch {
        setObligations([]);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load audits");
    }
  }
  useEffect(() => { load(); }, []);

  async function saveAudit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/lcms/audits", {
        method: "POST",
        json: { ...auditForm, scope: auditForm.scope || undefined, auditorName: auditForm.auditorName || undefined, endDate: auditForm.endDate || undefined, overallRating: auditForm.overallRating || undefined },
      });
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the audit");
    } finally { setBusy(false); }
  }

  async function saveFinding(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/lcms/findings", {
        method: "POST",
        json: { ...findingForm, dueDate: findingForm.dueDate || undefined, ownerPersonId: findingForm.ownerPersonId || undefined },
      });
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the finding");
    } finally { setBusy(false); }
  }

  async function saveAction(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/lcms/actions", {
        method: "POST",
        json: {
          ...actionForm,
          findingId: actionForm.findingId || undefined,
          obligationId: actionForm.obligationId || undefined,
          dueDate: actionForm.dueDate || undefined,
          ownerPersonId: actionForm.ownerPersonId || undefined,
          actionType: actionForm.actionType || undefined,
          source: actionForm.source || undefined,
        },
      });
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the action");
    } finally { setBusy(false); }
  }

  async function closeFinding(row: Finding) {
    try {
      await api(`/api/lcms/findings/${row._id}`, { method: "PATCH", json: { status: "closed" } });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not close the finding"); }
  }
  async function closeAction(row: Action) {
    try {
      await api(`/api/lcms/actions/${row._id}`, { method: "PATCH", json: { status: "completed" } });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not complete the action"); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance audits</h2>
          <p className="text-sm text-slate-500">Audits, findings and corrective actions.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setModal("finding")}>+ Finding</button>
          <button type="button" className="btn-secondary" onClick={() => setModal("action")}>+ Action</button>
          <button type="button" className="btn-primary" onClick={() => setModal("audit")}>+ Audit</button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[850px]">
          <thead><tr><th>Audit</th><th>Type</th><th>Dates</th><th>Findings</th><th>Status</th><th>Rating</th></tr></thead>
          <tbody>
            {audits.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No audits yet.</td></tr>}
            {audits.map((a) => (
              <tr key={a._id}>
                <td><p className="font-medium text-slate-800">{a.title}</p><p className="text-xs text-slate-500">{a.scope || a.auditorName || "—"}</p></td>
                <td className="text-sm capitalize text-slate-600">{a.auditType}</td>
                <td className="text-sm text-slate-600">{a.startDate}{a.endDate ? ` → ${a.endDate}` : ""}</td>
                <td className="text-sm text-slate-600">{a.openFindings} open / {a.findingCount} total</td>
                <td><StatusBadge status={a.status} /></td>
                <td className="text-sm text-slate-600">{a.overallRating || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card overflow-x-auto">
          <h3 className="mb-3 p-4 pb-0 text-sm font-semibold text-slate-900">Findings</h3>
          <table className="table-base w-full min-w-[500px]">
            <thead><tr><th>Finding</th><th>Severity</th><th>Due</th><th>Status</th><th /></tr></thead>
            <tbody>
              {findings.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-sm text-slate-500">No findings.</td></tr>}
              {findings.map((f) => (
                <tr key={f._id}>
                  <td><p className="text-sm text-slate-800">{f.finding}</p><p className="text-xs text-slate-500">{f.auditTitle || "—"}</p></td>
                  <td className="text-sm capitalize text-slate-600">{f.severity}</td>
                  <td className="text-sm text-slate-600">{f.dueDate || "—"}</td>
                  <td><StatusBadge status={f.status} /></td>
                  <td className="text-right">{f.status !== "closed" && <button type="button" className="btn-secondary btn-xs" onClick={() => closeFinding(f)}>Close</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card overflow-x-auto">
          <h3 className="mb-3 p-4 pb-0 text-sm font-semibold text-slate-900">Corrective actions</h3>
          <table className="table-base w-full min-w-[500px]">
            <thead><tr><th>Action</th><th>Priority</th><th>Owner</th><th>Due</th><th>Status</th><th /></tr></thead>
            <tbody>
              {actions.length === 0 && <tr><td colSpan={6} className="py-6 text-center text-sm text-slate-500">No actions.</td></tr>}
              {actions.map((a) => (
                <tr key={a._id}>
                  <td><p className="text-sm text-slate-800">{a.title}</p><p className="text-xs text-slate-500">{a.obligationText || a.findingText || "—"}</p></td>
                  <td className="text-sm capitalize text-slate-600">{a.priority || "normal"}</td>
                  <td className="text-sm text-slate-600">{a.ownerName || "—"}</td>
                  <td className="text-sm text-slate-600">{a.dueDate || "—"}</td>
                  <td><StatusBadge status={a.status} /></td>
                  <td className="text-right">{a.status !== "completed" && a.status !== "verified" && <button type="button" className="btn-secondary btn-xs" onClick={() => closeAction(a)}>Complete</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal === "audit" && (
        <Modal title="Add audit" onClose={() => setModal(null)} size="lg">
          <form onSubmit={saveAudit} className="space-y-3">
            <label><span className="label">Title *</span><input className="input" required value={auditForm.title} onChange={(e) => setAuditForm({ ...auditForm, title: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Type</span><select className="input" value={auditForm.auditType} onChange={(e) => setAuditForm({ ...auditForm, auditType: e.target.value })}>{["internal", "external", "regulatory"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <label><span className="label">Status</span><select className="input" value={auditForm.status} onChange={(e) => setAuditForm({ ...auditForm, status: e.target.value })}>{["planned", "in_progress", "completed", "closed"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</select></label>
              <label><span className="label">Start date *</span><input type="date" className="input" required value={auditForm.startDate} onChange={(e) => setAuditForm({ ...auditForm, startDate: e.target.value })} /></label>
              <label><span className="label">End date</span><input type="date" className="input" value={auditForm.endDate} onChange={(e) => setAuditForm({ ...auditForm, endDate: e.target.value })} /></label>
              <label><span className="label">Auditor</span><input className="input" value={auditForm.auditorName} onChange={(e) => setAuditForm({ ...auditForm, auditorName: e.target.value })} /></label>
              <label><span className="label">Overall rating</span><input className="input" value={auditForm.overallRating} onChange={(e) => setAuditForm({ ...auditForm, overallRating: e.target.value })} /></label>
            </div>
            <label><span className="label">Scope</span><textarea className="input" rows={2} value={auditForm.scope} onChange={(e) => setAuditForm({ ...auditForm, scope: e.target.value })} /></label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </Modal>
      )}

      {modal === "finding" && (
        <Modal title="Add finding" onClose={() => setModal(null)}>
          <form onSubmit={saveFinding} className="space-y-3">
            <label><span className="label">Audit *</span><select className="input" required value={findingForm.auditId} onChange={(e) => setFindingForm({ ...findingForm, auditId: e.target.value })}><option value="">Select audit</option>{audits.map((a) => <option key={a._id} value={a._id}>{a.title}</option>)}</select></label>
            <label><span className="label">Finding *</span><textarea className="input" required rows={3} value={findingForm.finding} onChange={(e) => setFindingForm({ ...findingForm, finding: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Severity</span><select className="input" value={findingForm.severity} onChange={(e) => setFindingForm({ ...findingForm, severity: e.target.value })}>{["low", "medium", "high", "critical"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <label><span className="label">Due date</span><input type="date" className="input" value={findingForm.dueDate} onChange={(e) => setFindingForm({ ...findingForm, dueDate: e.target.value })} /></label>
              <label><span className="label">Owner</span><select className="input" value={findingForm.ownerPersonId} onChange={(e) => setFindingForm({ ...findingForm, ownerPersonId: e.target.value })}><option value="">—</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>
              <label><span className="label">Status</span><select className="input" value={findingForm.status} onChange={(e) => setFindingForm({ ...findingForm, status: e.target.value })}>{["open", "in_progress", "closed"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</select></label>
            </div>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </Modal>
      )}

      {modal === "action" && (
        <Modal title="Add corrective action" onClose={() => setModal(null)}>
          <form onSubmit={saveAction} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Linked finding</span><select className="input" value={actionForm.findingId} onChange={(e) => setActionForm({ ...actionForm, findingId: e.target.value })}><option value="">—</option>{findings.map((f) => <option key={f._id} value={f._id}>{f.finding}</option>)}</select></label>
              <label><span className="label">Linked obligation</span><select className="input" value={actionForm.obligationId} onChange={(e) => setActionForm({ ...actionForm, obligationId: e.target.value })}><option value="">—</option>{obligations.map((o) => <option key={o._id} value={o._id}>{o.requirement}</option>)}</select></label>
            </div>
            <label><span className="label">Action *</span><input className="input" required value={actionForm.title} onChange={(e) => setActionForm({ ...actionForm, title: e.target.value })} /></label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className="label">Priority</span><select className="input" value={actionForm.priority} onChange={(e) => setActionForm({ ...actionForm, priority: e.target.value })}>{["low", "normal", "high", "urgent"].map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
              <label><span className="label">Action type</span><input className="input" value={actionForm.actionType} onChange={(e) => setActionForm({ ...actionForm, actionType: e.target.value })} placeholder="Corrective, preventive, evidence…" /></label>
              <label><span className="label">Source</span><input className="input" value={actionForm.source} onChange={(e) => setActionForm({ ...actionForm, source: e.target.value })} placeholder="Audit, self-assessment, regulator…" /></label>
              <label><span className="label">Due date</span><input type="date" className="input" value={actionForm.dueDate} onChange={(e) => setActionForm({ ...actionForm, dueDate: e.target.value })} /></label>
              <label><span className="label">Owner</span><select className="input" value={actionForm.ownerPersonId} onChange={(e) => setActionForm({ ...actionForm, ownerPersonId: e.target.value })}><option value="">—</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}</select></label>
              <label><span className="label">Status</span><select className="input" value={actionForm.status} onChange={(e) => setActionForm({ ...actionForm, status: e.target.value })}>{["open", "in_progress", "completed", "verified"].map((x) => <option key={x} value={x}>{x.replace("_", " ")}</option>)}</select></label>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={actionForm.evidenceRequired} onChange={(e) => setActionForm({ ...actionForm, evidenceRequired: e.target.checked })} className="h-4 w-4 accent-indigo-600" />
              Evidence required for closure
            </label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
