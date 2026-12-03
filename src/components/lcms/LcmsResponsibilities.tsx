"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface Responsibility {
  _id: string;
  entityType: string;
  entityId: string;
  personId: string | null;
  departmentId: string | null;
  personName: string | null;
  departmentName: string | null;
  role: string;
  active: boolean;
}
interface Person { _id: string; name: string }
interface Dept { _id: string; name: string }
interface EntityOption { _id: string; label: string }

const ROLE_LABELS: Record<string, string> = {
  owner: "Owner",
  approver: "Approver",
  reviewer: "Reviewer",
  evidence_custodian: "Evidence custodian",
};

export default function LcmsResponsibilities() {
  const [rows, setRows] = useState<Responsibility[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [obligations, setObligations] = useState<EntityOption[]>([]);
  const [actions, setActions] = useState<EntityOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    entityType: "obligation",
    entityId: "",
    personId: "",
    departmentId: "",
    role: "owner",
  });

  async function load() {
    try {
      const [r, p, d] = await Promise.all([
        api<{ rows: Responsibility[] }>("/api/lcms/responsibilities"),
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<{ rows: Dept[] }>("/api/lcms/departments"),
      ]);
      setRows(r.rows);
      setPeople(p.rows);
      setDepartments(d.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load responsibilities");
    }
    try {
      const o = await api<{ rows: Array<{ _id: string; requirement: string }> }>("/api/lcms/compliance");
      setObligations(o.rows.map((x) => ({ _id: x._id, label: x.requirement })));
    } catch { setObligations([]); }
    try {
      const a = await api<{ rows: Array<{ _id: string; title: string }> }>("/api/lcms/actions");
      setActions(a.rows.map((x) => ({ _id: x._id, label: x.title })));
    } catch { setActions([]); }
  }
  useEffect(() => { load(); }, []);

  const options = form.entityType === "obligation" ? obligations : form.entityType === "action" ? actions : [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/lcms/responsibilities", {
        method: "POST",
        json: {
          entityType: form.entityType,
          entityId: form.entityId,
          personId: form.personId || undefined,
          departmentId: form.departmentId || undefined,
          role: form.role,
        },
      });
      setModal(false);
      setForm({ entityType: "obligation", entityId: "", personId: "", departmentId: "", role: "owner" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not assign responsibility");
    } finally { setBusy(false); }
  }

  async function remove(row: Responsibility) {
    if (!window.confirm("Remove this responsibility?")) return;
    try {
      await api(`/api/lcms/responsibilities/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not remove responsibility"); }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Responsibility matrix</h2>
          <p className="text-sm text-slate-500">Assign owners, approvers, reviewers and evidence custodians to obligations and actions.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setModal(true)}>+ Assign responsibility</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[800px]">
          <thead><tr><th>Entity</th><th>Responsible</th><th>Role</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-sm text-slate-500">No responsibilities assigned yet.</td></tr>}
            {rows.map((row) => (
              <tr key={row._id}>
                <td className="text-sm text-slate-700">{row.entityType} · {row.entityId.slice(0, 8)}…</td>
                <td className="text-sm text-slate-700">{row.personName || row.departmentName || "—"}</td>
                <td><StatusBadge status={ROLE_LABELS[row.role] || row.role} /></td>
                <td className="text-sm text-slate-600">{row.active ? "Active" : "Inactive"}</td>
                <td className="text-right"><button type="button" className="btn-secondary btn-xs text-red-600" onClick={() => remove(row)}>Remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title="Assign responsibility" onClose={() => setModal(false)}>
          <form onSubmit={save} className="space-y-3">
            <label><span className="label">Applies to</span>
              <select className="input" value={form.entityType} onChange={(e) => setForm({ ...form, entityType: e.target.value, entityId: "" })}>
                <option value="obligation">Legal obligation</option>
                <option value="action">Compliance action</option>
              </select>
            </label>
            <label><span className="label">Record *</span>
              <select className="input" required value={form.entityId} onChange={(e) => setForm({ ...form, entityId: e.target.value })}>
                <option value="">Select record</option>
                {options.map((o) => <option key={o._id} value={o._id}>{o.label}</option>)}
              </select>
            </label>
            <label><span className="label">Role</span>
              <select className="input" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                {Object.entries(ROLE_LABELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label><span className="label">Person</span>
              <select className="input" value={form.personId} onChange={(e) => setForm({ ...form, personId: e.target.value })}>
                <option value="">—</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
            <label><span className="label">Or department</span>
              <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">—</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            </label>
            <p className="text-xs text-slate-500">Choose a person or a department. At least one is required.</p>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Assign</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
