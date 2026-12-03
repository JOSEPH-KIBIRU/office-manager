"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";

interface Policy {
  _id: string;
  code: string | null;
  title: string;
  category: string | null;
  status: string;
  ownerName: string | null;
  approverName: string | null;
  departmentName: string | null;
  reviewDate: string | null;
  nextReviewDate: string | null;
  currentVersionId: string | null;
  currentVersionNumber: number | null;
  versionCount: number;
}
interface PolicyDetail extends Policy {
  versions: Array<{ _id: string; versionNumber: number; content: string; status: string; changeNote: string | null }>;
}

const EMPTY = {
  title: "",
  code: "",
  category: "",
  status: "draft",
  reviewDate: "",
  nextReviewDate: "",
  content: "",
};

export default function LcmsPolicies() {
  const [rows, setRows] = useState<Policy[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<Policy | "new" | null>(null);
  const [detail, setDetail] = useState<PolicyDetail | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const data = await api<{ rows: Policy[] }>("/api/lcms/policies");
      setRows(data.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load policies");
    }
  }
  useEffect(() => { load(); }, []);

  function openNew() {
    setForm(EMPTY);
    setDetail(null);
    setModal("new");
  }

  async function openEdit(row: Policy) {
    setError(null);
    try {
      const data = await api<{ row: PolicyDetail | null }>(`/api/lcms/policies/${row._id}`);
      const p = data.row;
      setDetail(p);
      const current = p?.versions.find((v) => v._id === p.currentVersionId) ?? p?.versions[0];
      setForm({
        title: p?.title ?? row.title,
        code: p?.code ?? "",
        category: p?.category ?? "",
        status: p?.status ?? row.status,
        reviewDate: p?.reviewDate ?? "",
        nextReviewDate: p?.nextReviewDate ?? "",
        content: current?.content ?? "",
      });
      setModal(row);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the policy");
    }
  }

  async function save(e: React.FormEvent, addVersion = false) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const editing = modal !== "new" ? modal : null;
    try {
      if (!editing) {
        await api("/api/lcms/policies", {
          method: "POST",
          json: {
            title: form.title,
            code: form.code || undefined,
            category: form.category || undefined,
            status: form.status,
            reviewDate: form.reviewDate || undefined,
            nextReviewDate: form.nextReviewDate || undefined,
            content: form.content || undefined,
            changeNote: "Initial version",
          },
        });
      } else {
        await api(`/api/lcms/policies/${editing._id}`, {
          method: "PATCH",
          json: {
            title: form.title,
            code: form.code || undefined,
            category: form.category || undefined,
            status: form.status,
            reviewDate: form.reviewDate || undefined,
            nextReviewDate: form.nextReviewDate || undefined,
          },
        });
        if (addVersion && form.content.trim()) {
          await api(`/api/lcms/policies/${editing._id}/versions`, {
            method: "POST",
            json: { content: form.content, changeNote: "Updated policy content" },
          });
        }
      }
      setModal(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the policy");
    } finally {
      setBusy(false);
    }
  }

  async function approve(row: Policy) {
    try {
      const data = await api<{ row: PolicyDetail | null }>(`/api/lcms/policies/${row._id}`);
      const version = data.row?.versions.find((v) => v._id === data.row?.currentVersionId) ?? data.row?.versions[0];
      if (!version) throw new Error("Add a policy version before approving");
      if (!window.confirm(`Approve version ${version.versionNumber} of ${row.title}?`)) return;
      await api(`/api/lcms/policies/${row._id}/approve`, {
        method: "POST",
        json: { versionId: version._id, publish: true },
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not approve the policy");
    }
  }

  async function remove(row: Policy) {
    if (!window.confirm(`Remove ${row.title}?`)) return;
    try {
      await api(`/api/lcms/policies/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not remove the policy");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Policies</h2>
          <p className="text-sm text-slate-500">Draft, review, approve and schedule policy reviews.</p>
        </div>
        <button type="button" className="btn-primary" onClick={openNew}>+ Add policy</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[900px]">
          <thead><tr><th>Policy</th><th>Owner</th><th>Review</th><th>Versions</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No policies captured yet.</td></tr>}
            {rows.map((row) => (
              <tr key={row._id}>
                <td><p className="font-medium text-slate-800">{row.title}</p><p className="text-xs text-slate-500">{row.code || "No code"}{row.category ? ` · ${row.category}` : ""}</p></td>
                <td className="text-sm text-slate-600">{row.ownerName || row.approverName || "—"}</td>
                <td className="text-sm text-slate-600">{row.nextReviewDate || row.reviewDate || "—"}</td>
                <td className="text-sm text-slate-600">{row.versionCount} version(s)</td>
                <td><StatusBadge status={row.status} /></td>
                <td className="whitespace-nowrap text-right">
                  <button type="button" className="btn-secondary btn-xs" onClick={() => openEdit(row)}>Edit</button>
                  <button type="button" className="btn-secondary btn-xs ml-1" onClick={() => approve(row)}>Approve</button>
                  <button type="button" className="btn-secondary btn-xs ml-1 text-red-600" onClick={() => remove(row)}>Remove</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <Modal title={modal === "new" ? "Add policy" : "Edit policy"} onClose={() => setModal(null)} size="lg">
          <form onSubmit={(e) => save(e, false)} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="sm:col-span-2"><span className="label">Title *</span><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
              <label><span className="label">Code</span><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></label>
              <label><span className="label">Category</span><input className="input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
              <label><span className="label">Status</span>
                <select className="input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                  {["draft", "in_review", "approved", "published", "retired"].map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}
                </select>
              </label>
              <label><span className="label">Review date</span><input type="date" className="input" value={form.reviewDate} onChange={(e) => setForm({ ...form, reviewDate: e.target.value })} /></label>
              <label><span className="label">Next review date</span><input type="date" className="input" value={form.nextReviewDate} onChange={(e) => setForm({ ...form, nextReviewDate: e.target.value })} /></label>
              <label className="sm:col-span-2"><span className="label">Policy content</span><textarea className="input" rows={8} value={form.content} onChange={(e) => setForm({ ...form, content: e.target.value })} placeholder="Write or paste the policy text…" /></label>
            </div>
            {detail && <p className="text-xs text-slate-500">Current version: {detail.currentVersionNumber ?? "—"} · {detail.versions.length} version(s)</p>}
            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setModal(null)}>Cancel</button>
              {modal !== "new" && <button type="button" className="btn-secondary" disabled={busy || !form.content.trim()} onClick={(e) => save(e, true)}>Save as new version</button>}
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save policy"}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
