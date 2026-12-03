"use client";

import { useEffect, useState } from "react";
import { Alert, Modal, StatusBadge, api } from "@/components/ui";
import { useUploadThing } from "@/lib/uploadthing";
import { encryptFile } from "@/lib/clientEncryption";
import { uploadThingProxyPath } from "@/lib/fileUrls";

interface DocumentRow {
  _id: string;
  title: string;
  type: string;
  visibility: string;
  status: string;
  ownerPersonId: string | null;
  departmentId: string | null;
  ownerName: string | null;
  departmentName: string | null;
  currentVersionId: string | null;
  versionCount: number;
  fileCount: number;
}
interface Person { _id: string; name: string }
interface Dept { _id: string; name: string }
interface FileRow {
  _id: string;
  fileKey: string;
  fileName: string;
  mimeType: string | null;
  size: number | null;
}
interface VersionRow {
  _id: string;
  versionNumber: number;
  changeNote: string | null;
  isCurrent: boolean;
  files: FileRow[];
}
interface DocumentDetail extends DocumentRow {
  versions: VersionRow[];
}

const EMPTY = {
  title: "",
  type: "evidence",
  visibility: "org",
  status: "active",
  ownerPersonId: "",
  departmentId: "",
};

export default function LcmsDocuments() {
  const { startUpload } = useUploadThing("lcmsDocument");
  const [rows, setRows] = useState<DocumentRow[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<DocumentDetail | null>(null);
  const [uploading, setUploading] = useState(false);

  async function load() {
    try {
      const [data, p, d] = await Promise.all([
        api<{ rows: DocumentRow[] }>("/api/lcms/documents"),
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<{ rows: Dept[] }>("/api/lcms/departments"),
      ]);
      setRows(data.rows);
      setPeople(p.rows);
      setDepartments(d.rows);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load documents");
    }
  }
  useEffect(() => { load(); }, []);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/api/lcms/documents", {
        method: "POST",
        json: {
          ...form,
          ownerPersonId: form.ownerPersonId || undefined,
          departmentId: form.departmentId || undefined,
        },
      });
      setCreating(false);
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create the document");
    } finally {
      setBusy(false);
    }
  }

  async function openDetail(row: DocumentRow) {
    setError(null);
    try {
      const data = await api<{ row: DocumentDetail | null }>(`/api/lcms/documents/${row._id}`);
      setDetail(data.row);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not open the document");
    }
  }

  async function newVersion() {
    if (!detail) return;
    const note = window.prompt("Change note for this version", "New version") ?? "";
    try {
      await api(`/api/lcms/documents/${detail._id}/versions`, { method: "POST", json: { changeNote: note } });
      await openDetail(detail);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create a version");
    }
  }

  async function uploadFiles(files: FileList | null) {
    if (!detail || !files || files.length === 0) return;
    setUploading(true);
    setError(null);
    try {
      let versionId = detail.versions[0]?._id ?? detail.currentVersionId;
      if (!versionId) {
        const created = await api<{ result: string }>(`/api/lcms/documents/${detail._id}/versions`, {
          method: "POST",
          json: { changeNote: "Initial version" },
        });
        versionId = created.result;
      }
      const encrypted = await Promise.all(Array.from(files).map(encryptFile));
      const uploaded = await startUpload(encrypted.map((e) => e.file));
      if (!uploaded?.length) throw new Error("Upload failed");
      for (let i = 0; i < uploaded.length; i += 1) {
        const file = uploaded[i];
        await api("/api/files/encrypt", {
          method: "POST",
          json: {
            key: file.key,
            encKey: encrypted[i].key,
            iv: encrypted[i].iv,
            name: encrypted[i].name,
            kind: "lcms",
          },
        });
        await api(`/api/lcms/documents/${detail._id}/files`, {
          method: "POST",
          json: {
            versionId,
            fileKey: file.key,
            fileName: encrypted[i].name,
            mimeType: file.type || encrypted[i].mime,
            size: file.size,
          },
        });
      }
      await openDetail(detail);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not upload the file");
    } finally {
      setUploading(false);
    }
  }

  async function remove(row: DocumentRow) {
    if (!window.confirm(`Archive ${row.title}?`)) return;
    try {
      await api(`/api/lcms/documents/${row._id}`, { method: "DELETE" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not archive the document");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance documents</h2>
          <p className="text-sm text-slate-500">Versioned evidence, licences and policy files.</p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setCreating(true)}>+ Add document</button>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-3 md:grid-cols-2">
        {rows.map((row) => (
          <button key={row._id} type="button" onClick={() => openDetail(row)} className="card p-4 text-left transition hover:border-indigo-200">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-semibold text-slate-800">{row.title}</p>
                <p className="text-xs text-slate-500">{row.type} · {row.visibility}</p>
              </div>
              <StatusBadge status={row.status} />
            </div>
            <p className="mt-2 text-xs text-slate-500">{row.versionCount} version(s) · {row.fileCount} file(s)</p>
          </button>
        ))}
        {rows.length === 0 && <p className="text-sm text-slate-500">No compliance documents yet.</p>}
      </div>

      {creating && (
        <Modal title="Add document" onClose={() => setCreating(false)}>
          <form onSubmit={create} className="space-y-4">
            <label><span className="label">Title *</span><input className="input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></label>
            <label><span className="label">Type</span>
              <select className="input" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}>
                {["licence", "policy", "evidence", "audit", "other"].map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
            </label>
            <label><span className="label">Visibility</span>
              <select className="input" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                <option value="org">Whole organisation</option>
                <option value="department">Department</option>
                <option value="restricted">Restricted</option>
              </select>
            </label>
            <label><span className="label">Owner</span>
              <select className="input" value={form.ownerPersonId} onChange={(e) => setForm({ ...form, ownerPersonId: e.target.value })}>
                <option value="">—</option>{people.map((p) => <option key={p._id} value={p._id}>{p.name}</option>)}
              </select>
            </label>
            <label><span className="label">Department</span>
              <select className="input" value={form.departmentId} onChange={(e) => setForm({ ...form, departmentId: e.target.value })}>
                <option value="">—</option>{departments.map((d) => <option key={d._id} value={d._id}>{d.name}</option>)}
              </select>
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setCreating(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Create"}</button>
            </div>
          </form>
        </Modal>
      )}

      {detail && (
        <Modal title={detail.title} onClose={() => setDetail(null)} size="lg">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-slate-500">{detail.versionCount} version(s) · {detail.fileCount} file(s)</p>
              <div className="flex gap-2">
                <button type="button" className="btn-secondary btn-xs" onClick={newVersion}>New version</button>
                <label className="btn-primary btn-xs cursor-pointer">
                  {uploading ? "Uploading…" : "Upload files"}
                  <input type="file" multiple className="hidden" disabled={uploading} onChange={(e) => uploadFiles(e.target.files)} />
                </label>
              </div>
            </div>

            <div className="space-y-3">
              {detail.versions.length === 0 && <p className="text-sm text-slate-500">No versions yet. Upload a file to create the first version.</p>}
              {detail.versions.map((v) => (
                <div key={v._id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-slate-800">Version {v.versionNumber}</p>
                    {v.isCurrent && <span className="badge bg-emerald-100 text-emerald-700">current</span>}
                  </div>
                  {v.changeNote && <p className="mt-1 text-xs text-slate-500">{v.changeNote}</p>}
                  <ul className="mt-2 space-y-1">
                    {v.files.map((f) => (
                      <li key={f._id}>
                        <a href={uploadThingProxyPath(f.fileKey)} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-700 hover:underline">
                          {f.fileName}
                        </a>
                      </li>
                    ))}
                    {v.files.length === 0 && <li className="text-xs text-slate-400">No files in this version.</li>}
                  </ul>
                </div>
              ))}
            </div>

            <div className="flex justify-between border-t border-slate-100 pt-3">
              <button type="button" className="btn-secondary text-red-600" onClick={() => { remove(detail); setDetail(null); }}>Archive document</button>
              <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>Close</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
