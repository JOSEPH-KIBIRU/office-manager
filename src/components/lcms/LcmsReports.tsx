"use client";

import { useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";
import { toCsv, htmlCell } from "@/lib/csv";

interface Licence { _id: string; title: string; authority: string | null; licenceNumber: string | null; expiryDate: string | null; status: string; ownerName: string | null; riskBand: string | null }
interface Policy { _id: string; title: string; code: string | null; status: string; nextReviewDate: string | null; ownerName: string | null }
interface Risk { _id: string; requirement: string; frequency: string; dueDate: string | null; status: string; band: string | null; score: number | null; ownerName: string | null }

function download(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function LcmsReports() {
  const [licences, setLicences] = useState<Licence[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [risks, setRisks] = useState<Risk[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api<{ rows: Licence[] }>("/api/lcms/licences"),
      api<{ rows: Policy[] }>("/api/lcms/policies"),
      api<{ rows: Risk[] }>("/api/lcms/compliance"),
    ])
      .then(([l, p, r]) => { setLicences(l.rows); setPolicies(p.rows); setRisks(r.rows); })
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load report data"));
  }, []);

  function licenceCsv() {
    download(
      "lcms-licence-register.csv",
      "text/csv;charset=utf-8",
      toCsv([
        ["Title", "Authority", "Number", "Expiry", "Status", "Owner", "Risk"],
        ...licences.map((l) => [l.title, l.authority ?? "", l.licenceNumber ?? "", l.expiryDate ?? "", l.status, l.ownerName ?? "", l.riskBand ?? ""]),
      ])
    );
  }

  function policyCsv() {
    download(
      "lcms-policy-register.csv",
      "text/csv;charset=utf-8",
      toCsv([
        ["Title", "Code", "Status", "Next review", "Owner"],
        ...policies.map((p) => [p.title, p.code ?? "", p.status, p.nextReviewDate ?? "", p.ownerName ?? ""]),
      ])
    );
  }

  function riskCsv() {
    download(
      "lcms-risk-matrix.csv",
      "text/csv;charset=utf-8",
      toCsv([
        ["Requirement", "Frequency", "Due", "Status", "Band", "Score", "Owner"],
        ...risks.map((r) => [r.requirement, r.frequency, r.dueDate ?? "", r.status, r.band ?? "", String(r.score ?? ""), r.ownerName ?? ""]),
      ])
    );
  }

  function excel() {
    const rows = [
      ["LCMS licence register"],
      ["Title", "Authority", "Number", "Expiry", "Status", "Owner", "Risk"],
      ...licences.map((l) => [l.title, l.authority ?? "", l.licenceNumber ?? "", l.expiryDate ?? "", l.status, l.ownerName ?? "", l.riskBand ?? ""]),
      [],
      ["LCMS policy register"],
      ["Title", "Code", "Status", "Next review", "Owner"],
      ...policies.map((p) => [p.title, p.code ?? "", p.status, p.nextReviewDate ?? "", p.ownerName ?? ""]),
      [],
      ["LCMS risk matrix"],
      ["Requirement", "Frequency", "Due", "Status", "Band", "Score", "Owner"],
      ...risks.map((r) => [r.requirement, r.frequency, r.dueDate ?? "", r.status, r.band ?? "", String(r.score ?? ""), r.ownerName ?? ""]),
    ];
    const table = `<table>${rows.map((row) => `<tr>${row.map((cell) => `<td>${htmlCell(cell)}</td>`).join("")}</tr>`).join("")}</table>`;
    download("lcms-reports.xls", "application/vnd.ms-excel;charset=utf-8", `<html><body>${table}</body></html>`);
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance reports</h2>
          <p className="text-sm text-slate-500">Export registers for management, auditors or regulators.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={licenceCsv}>Licences CSV</button>
          <button type="button" className="btn-secondary" onClick={policyCsv}>Policies CSV</button>
          <button type="button" className="btn-secondary" onClick={riskCsv}>Risks CSV</button>
          <button type="button" className="btn-secondary" onClick={excel}>Excel workbook</button>
          <button type="button" className="btn-primary" onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="card p-4"><p className="text-sm text-slate-500">Licences</p><p className="mt-1 text-2xl font-bold text-slate-900">{licences.length}</p></div>
        <div className="card p-4"><p className="text-sm text-slate-500">Policies</p><p className="mt-1 text-2xl font-bold text-slate-900">{policies.length}</p></div>
        <div className="card p-4"><p className="text-sm text-slate-500">Risk items</p><p className="mt-1 text-2xl font-bold text-slate-900">{risks.length}</p></div>
      </div>

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[800px]">
          <thead><tr><th>Licence</th><th>Expiry</th><th>Status</th><th>Owner</th><th>Risk</th></tr></thead>
          <tbody>
            {licences.slice(0, 20).map((l) => (
              <tr key={l._id}>
                <td className="text-sm text-slate-800">{l.title}</td>
                <td className="text-sm text-slate-600">{l.expiryDate || "—"}</td>
                <td className="text-sm text-slate-600">{l.status}</td>
                <td className="text-sm text-slate-600">{l.ownerName || "—"}</td>
                <td className="text-sm text-slate-600">{l.riskBand || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">The exports include every record in the register, not just the preview rows. CSV cells are escaped against spreadsheet formula injection.</p>
    </div>
  );
}
