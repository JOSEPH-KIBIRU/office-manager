"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, api } from "@/components/ui";

interface Person {
  _id: string;
  name: string;
  email: string | null;
  phone: string | null;
  title: string | null;
  departmentName: string | null;
  active: boolean;
}
interface Dept { _id: string; name: string }

export default function LcmsSettings() {
  const [people, setPeople] = useState<Person[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<"person" | "department" | null>(null);
  const [person, setPerson] = useState({ name: "", email: "", phone: "", title: "", departmentId: "" });
  const [deptName, setDeptName] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [p, d] = await Promise.all([
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<{ rows: Dept[] }>("/api/lcms/departments"),
      ]);
      setPeople(p.rows);
      setDepartments(d.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load LCMS settings");
    }
  }
  useEffect(() => { load(); }, []);

  async function savePerson(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/lcms/people", {
        method: "POST",
        json: {
          name: person.name,
          email: person.email || undefined,
          phone: person.phone || undefined,
          title: person.title || undefined,
          departmentId: person.departmentId || undefined,
        },
      });
      setModal(null);
      setPerson({ name: "", email: "", phone: "", title: "", departmentId: "" });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the responsible person");
    } finally { setBusy(false); }
  }

  async function saveDepartment(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/lcms/departments", { method: "POST", json: { name: deptName } });
      setModal(null);
      setDeptName("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add the department");
    } finally { setBusy(false); }
  }

  async function deactivate(row: Person) {
    if (!window.confirm(`Deactivate ${row.name}?`)) return;
    try {
      await api(`/api/lcms/people/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : "Could not deactivate the person"); }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">LCMS settings</h2>
          <p className="text-sm text-slate-500">Departments and responsible people used across compliance records.</p>
        </div>
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" onClick={() => setModal("department")}>+ Department</button>
          <button type="button" className="btn-primary" onClick={() => setModal("person")}>+ Responsible person</button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card p-4">
          <h3 className="text-sm font-semibold text-slate-900">Departments</h3>
          <p className="mt-1 text-xs text-slate-500">Reuses the organisation’s department table; no HR module access is required.</p>
          <ul className="mt-3 divide-y divide-slate-100">
            {departments.map((d) => <li key={d._id} className="py-2 text-sm text-slate-700">{d.name}</li>)}
            {departments.length === 0 && <li className="py-2 text-sm text-slate-500">No departments yet.</li>}
          </ul>
        </div>

        <div className="card overflow-x-auto">
          <h3 className="p-4 pb-0 text-sm font-semibold text-slate-900">Responsible people</h3>
          <table className="table-base w-full min-w-[450px]">
            <thead><tr><th>Name</th><th>Contact</th><th>Department</th><th>Status</th><th /></tr></thead>
            <tbody>
              {people.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-sm text-slate-500">No responsible people yet.</td></tr>}
              {people.map((p) => (
                <tr key={p._id}>
                  <td><p className="text-sm font-medium text-slate-800">{p.name}</p><p className="text-xs text-slate-500">{p.title || "—"}</p></td>
                  <td className="text-sm text-slate-600">{p.email || p.phone || "—"}</td>
                  <td className="text-sm text-slate-600">{p.departmentName || "—"}</td>
                  <td className="text-sm text-slate-600">{p.active ? "Active" : "Inactive"}</td>
                  <td className="text-right">{p.active && <button type="button" className="btn-secondary btn-xs" onClick={() => deactivate(p)}>Deactivate</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal === "person" && (
        <Modal title="Add responsible person" onClose={() => setModal(null)}>
          <form onSubmit={savePerson} className="space-y-3">
            <label><span className="label">Name *</span><input className="input" required value={person.name} onChange={(e) => setPerson({ ...person, name: e.target.value })} /></label>
            <label><span className="label">Email</span><input type="email" className="input" value={person.email} onChange={(e) => setPerson({ ...person, email: e.target.value })} /></label>
            <label><span className="label">Phone</span><input className="input" value={person.phone} onChange={(e) => setPerson({ ...person, phone: e.target.value })} /></label>
            <label><span className="label">Job title</span><input className="input" value={person.title} onChange={(e) => setPerson({ ...person, title: e.target.value })} /></label>
            <label><span className="label">Department</span><select className="input" value={person.departmentId} onChange={(e) => setPerson({ ...person, departmentId: e.target.value })}><option value="">—</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}</select></label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </Modal>
      )}

      {modal === "department" && (
        <Modal title="Add department" onClose={() => setModal(null)}>
          <form onSubmit={saveDepartment} className="space-y-3">
            <label><span className="label">Department name *</span><input className="input" required value={deptName} onChange={(e) => setDeptName(e.target.value)} /></label>
            <div className="flex justify-end gap-2"><button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn-primary" disabled={busy}>Save</button></div>
          </form>
        </Modal>
      )}
    </div>
  );
}
