"use client";

import { useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";

interface HistoryRow {
  _id: string;
  entityType: string;
  entityId: string;
  action: string;
  changedBy: string;
  changedByName?: string | null;
  changedAt: number;
  before: unknown;
  after: unknown;
}

function summary(value: unknown): string {
  if (value == null) return "—";
  try {
    const text = JSON.stringify(value);
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  } catch {
    return "—";
  }
}

export default function LcmsHistory() {
  const [rows, setRows] = useState<HistoryRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ rows: HistoryRow[] }>("/api/lcms/history")
      .then((d) => setRows(d.rows))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load history"));
  }, []);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-slate-900">Compliance history</h2>
        <p className="text-sm text-slate-500">Append-only changes to obligations, actions, evidence and responsibilities.</p>
      </div>
      {error && <Alert kind="error">{error}</Alert>}
      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[900px]">
          <thead><tr><th>When</th><th>Actor</th><th>Entity</th><th>Action</th><th>Before</th><th>After</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-sm text-slate-500">No history recorded yet.</td></tr>}
            {rows.map((r) => (
              <tr key={r._id}>
                <td className="whitespace-nowrap text-xs text-slate-600">{new Date(r.changedAt).toLocaleString("en-GB")}</td>
                <td className="text-sm text-slate-700">{r.changedByName || r.changedBy}</td>
                <td className="text-sm text-slate-600">{r.entityType} · {r.entityId.slice(0, 8)}…</td>
                <td className="text-sm font-medium text-slate-800">{r.action}</td>
                <td className="max-w-72 break-all text-xs text-slate-500">{summary(r.before)}</td>
                <td className="max-w-72 break-all text-xs text-slate-500">{summary(r.after)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
