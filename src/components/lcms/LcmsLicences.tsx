"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface Licence {
  _id: string;
  title: string;
  authority: string | null;
  licenceNumber: string | null;
  category: string | null;
  expiryDate: string | null;
  status: string;
  ownerPersonId: string | null;
  departmentId: string | null;
  ownerName: string | null;
  departmentName: string | null;
  riskLikelihood: number | null;
  riskImpact: number | null;
  riskBand: string | null;
  riskScore: number | null;
  reminderDays: number | null;
  notes: string | null;
}
interface Person { _id: string; name: string }
interface Dept { _id: string; name: string }

const EMPTY = {
  title: "",
  authority: "",
  licenceNumber: "",
  category: "",
  expiryDate: "",
  status: "active",
  ownerPersonId: "",
  departmentId: "",
  riskLikelihood: "",
  riskImpact: "",
  reminderDays: "30",
  notes: "",
};

function bandClass(band: string | null) {
  if (band === "red") return "bg-red-100 text-red-700";
  if (band === "amber") return "bg-amber-100 text-amber-700";
  if (band === "green") return "bg-emerald-100 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

export default function LcmsLicences() {
  const [rows, setRows] = useState<Licence[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<Licence | "new" | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [l, p, d] = await Promise.all([
        api<{ rows: Licence[] }>("/api/lcms/licences"),
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<{ rows: Dept[] }>("/api/lcms/departments"),
      ]);
      setRows(l.rows);
      setPeople(p.rows);
      setDepartments(d.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load licences");
    }
  }

  useEffect(() => { load(); }, []);

  function openNew() {
    setForm(EMPTY);
    setModal("new");
  }
  function openEdit(row: Licence) {
    setForm({
      title: row.title,
      authority: row.authority ?? "",
      licenceNumber: row.licenceNumber ?? "",
      category: row.category ?? "",
      expiryDate: row.expiryDate ?? "",
      status: row.status,
      ownerPersonId: row.ownerPersonId ?? "",
      departmentId: row.departmentId ?? "",
      riskLikelihood: row.riskLikelihood ? String(row.riskLikelihood) : "",
      riskImpact: row.riskImpact ? String(row.riskImpact) : "",
      reminderDays: String(row.reminderDays ?? 30),
      notes: row.notes ?? "",
    });
    setModal(row);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body = {
      title: form.title,
      authority: form.authority || undefined,
      licenceNumber: form.licenceNumber || undefined,
      category: form.category || undefined,
      expiryDate: form.expiryDate || undefined,
      status: form.status,
      ownerPersonId: form.ownerPersonId || undefined,
      departmentId: form.departmentId || undefined,
      riskLikelihood: form.riskLikelihood ? Number(form.riskLikelihood) : undefined,
      riskImpact: form.riskImpact ? Number(form.riskImpact) : undefined,
      reminderDays: Number(form.reminderDays) || 30,
      notes: form.notes || undefined,
    };
    try {
      const editing = modal !== "new" ? modal : null;
      await api(`/api/lcms/licences${editing ? `/${editing._id}` : ""}`, {
        method: editing ? "PATCH" : "POST",
        json: body,
      });
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the licence");
    } finally {
      setBusy(false);
    }
  }

  async function remove(row: Licence) {
    if (!window.confirm(`Remove ${row.title}?`)) return;
    try {
      await api(`/api/lcms/licences/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the licence");
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Licences &amp; permits</h2>
          <p className="text-sm text-slate-500">Track statutory registrations, renewals and risk.</p>
        </div>
        <button type="button" className="btn-primary" onClick={openNew}>+ Add licence</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[900px]">
          <thead>
            <tr>
              <th>Licence</th>
              <th>Authority</th>
              <th>Expiry</th>
              <th>Owner</th>
              <th>Risk</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr><td colSpan={7} className="py-8 text-center text-sm text-slate-500">No licences captured yet.</td></tr>
            )}
            {rows.map((row) => (
              <tr key={row._id}>
                <td>
                  <p className="font-medium text-slate-800">{row.title}</p>
                  <p className="text-xs text-slate-500">{row.licenceNumber || "No number"}{row.category ? ` · ${row.category}` : ""}</p>
                </td>
                <td className="text-sm text-slate-600">{row.authority || "—"}</td>
                <td className="text-sm">
                  <span className={row.expiryDate && row.expiryDate < today ? "font-semibold text-red-600" : "text-slate-600"}>
                    {row.expiryDate || "—"}
                  </span>
                </td>
                <td className="text-sm text-slate-600">{row.ownerName || row.departmentName || "—"}</td>
                <td>
                  <span className={`badge ${bandClass(row.riskBand)}`}>
                    {row.riskBand ? `${row.riskBand} · ${row.riskScore}` : "Not assessed"}
                  </span>
                </td>
                <td><StatusBadge status={row.status} /></td>
                <td className="whitespace-nowrap text-right">
                  <button type="button" className="btn-secondary btn-xs" onClick={() => openEdit(row)}>Edit</button>
                  <button type="button" className="btn-secondary btn-xs ml-1 text-red-600" onClick={() => remove(row)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={modal === "new" ? "Add licence" : "Edit licence"} onClose={() => setModal(null)} size="lg">
          <form onSubmit={save} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2">
                <span className="label">Title *</span>
                <input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </label>
              <label><span className="label">Authority</span><input className="input" value={form.authority} onChange={(e) => setForm({ ...form, authority: e.target.value })} /></label>
              <label><span className="label">Licence number</span><input className="input" value={form.licenceNumber} onChange={(e) => setForm({ ...form, licenceNumber: e.target.value })} /></label>
              <label><span className="label">Category</span><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
              <label><span className="label">Expiry date</span><input type="date" className="input" value={form.expiryDate} onChange={(e) => setForm({ ...form, expiryDate: e.target.value })} /></label>
              <label><span className="label">Status</span>
                <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {["active", "expiring", "expired", "suspended", "revoked"].map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
              </label>
              <label><span className="label">Remind before expiry (days)</span><input type="number" min="1" max="365" className="input" value={form.reminderDays} onChange={(e) => setForm({ ...form, reminderDays: e.target.value })} /></label>
              <label><span className="label">Responsible person</span>
                <select className="input" value={form.ownerPersonId} onChange={(e) => setForm({ ...form, ownerPersonId: e.target.value })}>
                  <option value="">—</option>
                  {people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
                </select>
              </label>
              <label><span className="label">Department</span>
                <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                  <option value="">—</option>
                  {departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
                </select>
              </label>
              <label><span className="label">Likelihood (1–5)</span><input type="number" min="1" max="5" className="input" value={form.riskLikelihood} onChange={(e) => setForm({ ...form, riskLikelihood: e.target.value })} /></label>
              <label><span className="label">Impact (1–5)</span><input type="number" min="1" max="5" className="input" value={form.riskImpact} onChange={(e) => setForm({ ...form, riskImpact: e.target.value })} /></label>
              <label className="sm:col-span-2"><span className="label">Notes</span><textarea className="input" rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save licence"}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
