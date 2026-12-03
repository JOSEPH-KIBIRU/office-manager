"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface Evidence {
  _id: string;
  documentId: string;
  documentTitle: string | null;
  documentStatus: string | null;
  entityType: string;
  entityId: string;
  evidenceType: string | null;
  status: string;
  notes: string | null;
  createdAt: number;
}
interface DocumentRow { _id: string; title: string; type: string }
interface EntityOption { _id: string; label: string }

export default function LcmsEvidence() {
  const [rows, setRows] = useState<Evidence[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [obligations, setObligations] = useState<EntityOption[]>([]);
  const [actions, setActions] = useState<EntityOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    documentId: "",
    entityType: "obligation",
    entityId: "",
    evidenceType: "",
    notes: "",
  });

  async function load() {
    try {
      const [e, d] = await Promise.all([
        api<{ rows: Evidence[] }>("/api/lcms/evidence"),
        api<{ rows: DocumentRow[] }>("/api/lcms/documents"),
      ]);
      setRows(e.rows);
      setDocuments(d.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load evidence");
    }
    try {
      const o = await api<{ rows: Array<{ _id: string; requirement: string }> }>("/api/lcms/compliance");
      setObligations(o.rows.map((r) => ({ _id: r._id, label: r.requirement })));
    } catch { setObligations([]); }
    try {
      const a = await api<{ rows: Array<{ _id: string; title: string }> }>("/api/lcms/actions");
      setActions(a.rows.map((r) => ({ _id: r._id, label: r.title })));
    } catch { setActions([]); }
  }
  useEffect(() => { load(); }, []);

  const entityOptions = form.entityType === "obligation" ? obligations : form.entityType === "action" ? actions : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/lcms/evidence", {
        method: "POST",
        json: {
          documentId: form.documentId,
          entityType: form.entityType,
          entityId: form.entityId,
          evidenceType: form.evidenceType || undefined,
          notes: form.notes || undefined,
        },
      });
      setModal(false);
      setForm({ documentId: "", entityType: "obligation", entityId: "", evidenceType: "", notes: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not link evidence");
    } finally { setBusy(false); }
  }

  async function setStatus(row: Evidence, status: "accepted" | "rejected") {
    try {
      await api(`/api/lcms/evidence/${row._id}`, { method: "PATCH", json: { status } });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update evidence"); }
  }

  async function remove(row: Evidence) {
    if (!window.confirm("Unlink this evidence?")) return;
    try {
      await api(`/api/lcms/evidence/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove evidence"); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance evidence</h2>
          <p className="text-sm text-slate-500">Link documents to obligations and actions, then accept or reject the evidence.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setModal(true)}>+ Link evidence</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[900px]">
          <thead><tr><th>Document</th><th>Linked to</th><th>Type</th><th>Status</th><th>Notes</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No evidence linked yet.</td></tr>}
            {rows.map((row) => (
              <tr key={row._id}>
                <td><p className="font-medium text-slate-800">{row.documentTitle || "Document"}</p><p className="text-xs text-slate-500">{row.documentStatus || "—"}</p></td>
                <td className="text-sm text-slate-600">{row.entityType} · {row.entityId.slice(0, 8)}…</td>
                <td className="text-sm text-slate-600">{row.evidenceType || "—"}</td>
                <td><StatusBadge status={row.status} /></td>
                <td className="max-w-56 truncate text-sm text-slate-600">{row.notes || "—"}</td>
                <td className="whitespace-nowrap text-right">
                  <button type="button" className="btn-secondary btn-xs" onClick={() => setStatus(row, "accepted")}>Accept</button>
                  <button type="button" className="btn-secondary btn-xs ml-1" onClick={() => setStatus(row, "rejected")}>Reject</button>
                  <button type="button" className="btn-secondary btn-xs ml-1 text-red-600" onClick={() => remove(row)}>Unlink</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title="Link evidence" onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <label><span className="label">Document *</span>
              <select className="input" required value={form.documentId} onChange={(e) => setForm({ ...form, documentId: e.target.value })}>
                <option value="">Select document</option>
                {documents.map((d) => <option key={d._id} value={d._id}>{d.title}</option>)}
              </select>
            </label>
            <label><span className="label">Link to</span>
              <select className="input" value={form.entityType} onChange={(e) => setForm({ ...form, entityType: e.target.value, entityId: "" })}>
                <option value="obligation">Legal obligation</option>
                <option value="action">Compliance action</option>
              </select>
            </label>
            <label><span className="label">Record *</span>
              <select className="input" required value={form.entityId} onChange={(e) => setForm({ ...form, entityId: e.target.value })}>
                <option value="">Select {form.entityType}</option>
                {entityOptions.map((o) => <option key={o._id} value={o._id}>{o.label}</option>)}
              </select>
              {entityOptions.length === 0 && <span className="mt-1 block text-xs text-amber-700">No {form.entityType}s available, or you do not have access to that register.</span>}
            </label>
            <label><span className="label">Evidence type</span><input className="input" value={form.evidenceType} onChange={(e) => setForm({ ...form, evidenceType: e.target.value })} placeholder="Certificate, inspection report, policy…" /></label>
            <label><span className="label">Notes</span><textarea className="input" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Link evidence</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
