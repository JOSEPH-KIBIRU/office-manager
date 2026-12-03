"use client";

import { useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";
import { DataTable, EmptyState } from "@/components/lcms/LcmsWidgets";
import { toCsv, htmlCell } from "@/lib/csv";

const REPORTS = [
  { key: "obligations", label: "Legal obligations" },
  { key: "licences", label: "Licences & permits" },
  { key: "policies", label: "Policies" },
  { key: "actions", label: "Compliance actions" },
  { key: "evidence", label: "Evidence" },
  { key: "findings", label: "Audit findings" },
  { key: "audits", label: "Audits" },
] as const;

type ReportKey = (typeof REPORTS)[number]["key"];

const STATUSES: Record<ReportKey, string[]> = {
  obligations: ["not_assessed", "compliant", "at_risk", "non_compliant"],
  licences: ["active", "expiring", "expired", "suspended", "revoked"],
  policies: ["draft", "in_review", "approved", "published", "retired"],
  actions: ["open", "in_progress", "completed", "verified"],
  evidence: ["pending", "accepted", "rejected", "expired"],
  findings: ["open", "in_progress", "closed"],
  audits: ["planned", "in_progress", "completed", "closed"],
};

interface ReportData {
  report: ReportKey;
  title: string;
  columns: string[];
  rows: Array<Array<string | number>>;
  total: number;
  generatedAt: number;
}

interface Filters {
  from: string;
  to: string;
  departmentId: string;
  ownerPersonId: string;
  status: string;
  band: string;
  search: string;
}

const EMPTY_FILTERS: Filters = {
  from: "",
  to: "",
  departmentId: "",
  ownerPersonId: "",
  status: "",
  band: "",
  search: "",
};

function download(filename: string, mime: string, content: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function label(value: string) {
  return value.replace(/_/g, " ");
}

export default function LcmsReports() {
  const [report, setReport] = useState<ReportKey>("obligations");
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [searchInput, setSearchInput] = useState("");
  const [data, setData] = useState<ReportData | null>(null);
  const [departments, setDepartments] = useState<Array<{ _id: string; name: string }>>([]);
  const [people, setPeople] = useState<Array<{ _id: string; name: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api<{ rows: Array<{ _id: string; name: string }> }>("/api/lcms/departments"),
      api<{ rows: Array<{ _id: string; name: string }> }>("/api/lcms/people"),
    ]).then(([deptResult, peopleResult]) => {
      if (deptResult.status === "fulfilled") setDepartments(deptResult.value.rows);
      if (peopleResult.status === "fulfilled") setPeople(peopleResult.value.rows);
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setFilters((current) => (current.search === searchInput ? current : { ...current, search: searchInput }));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams({ report });
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    api<ReportData>(`/api/lcms/reports?${params.toString()}`)
      .then((result) => {
        if (!ignore) setData(result);
      })
      .catch((e) => {
        if (!ignore) setError(e instanceof Error ? e.message : "Could not load the report");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [report, filters]);

  function chooseReport(next: ReportKey) {
    setReport(next);
    setFilters((current) => ({ ...current, status: "", band: "" }));
  }

  function update(next: Partial<Filters>) {
    setFilters((current) => ({ ...current, ...next }));
  }

  function clear() {
    setFilters(EMPTY_FILTERS);
    setSearchInput("");
  }

  function exportCsv() {
    if (!data) return;
    download(
      `lcms-${data.report}-register.csv`,
      "text/csv;charset=utf-8",
      toCsv([data.columns, ...data.rows])
    );
  }

  function exportExcel() {
    if (!data) return;
    const table = `<table>${[data.columns, ...data.rows]
      .map((row) => `<tr>${row.map((cell) => `<td>${htmlCell(cell)}</td>`).join("")}</tr>`)
      .join("")}</table>`;
    download(
      `lcms-${data.report}-register.xls`,
      "application/vnd.ms-excel;charset=utf-8",
      `<html><body>${table}</body></html>`
    );
  }

  const bandVisible = report === "obligations" || report === "licences";
  const preview = data?.rows.slice(0, 50) ?? [];
  const activeFilters = Object.values(filters).filter(Boolean).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance reports</h2>
          <p className="text-sm text-slate-500">
            Filter, preview and export a register for management, auditors or regulators.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={exportCsv} disabled={!data || data.rows.length === 0}>
            Export CSV
          </button>
          <button type="button" className="btn-secondary" onClick={exportExcel} disabled={!data || data.rows.length === 0}>
            Export Excel
          </button>
          <button type="button" className="btn-primary" onClick={() => window.print()} disabled={!data}>
            Print / PDF
          </button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <section className="card p-4" aria-label="Report filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label>
            <span className="label">Report</span>
            <select className="input" value={report} onChange={(e) => chooseReport(e.target.value as ReportKey)}>
              {REPORTS.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">From</span>
            <input type="date" className="input" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label>
            <span className="label">To</span>
            <input type="date" className="input" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label>
            <span className="label">Department</span>
            <select
              className="input"
              value={filters.departmentId}
              onChange={(e) => update({ departmentId: e.target.value })}
            >
              <option value="">All departments</option>
              {departments.map((department) => (
                <option key={department._id} value={department._id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Owner / auditor</span>
            <select
              className="input"
              value={filters.ownerPersonId}
              onChange={(e) => update({ ownerPersonId: e.target.value })}
            >
              <option value="">All people</option>
              {people.map((person) => (
                <option key={person._id} value={person._id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Status</span>
            <select className="input" value={filters.status} onChange={(e) => update({ status: e.target.value })}>
              <option value="">All statuses</option>
              {STATUSES[report].map((status) => (
                <option key={status} value={status}>
                  {label(status)}
                </option>
              ))}
            </select>
          </label>
          {bandVisible && (
            <label>
              <span className="label">Risk band</span>
              <select className="input" value={filters.band} onChange={(e) => update({ band: e.target.value })}>
                <option value="">All bands</option>
                <option value="green">Green</option>
                <option value="amber">Amber</option>
                <option value="red">Red</option>
              </select>
            </label>
          )}
          <label className={bandVisible ? "" : "lg:col-span-2"}>
            <span className="label">Search</span>
            <input
              className="input"
              type="search"
              value={searchInput}
              placeholder="Code, title, authority…"
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            {data ? `${data.total} matching record(s). Preview shows the first ${Math.min(50, data.total)}.` : "Loading report…"}
            {data?.generatedAt ? ` Generated ${new Date(data.generatedAt).toLocaleTimeString("en-GB")}.` : ""}
          </p>
          {activeFilters > 0 && (
            <button type="button" className="btn-secondary btn-xs" onClick={clear}>
              Clear {activeFilters} filter{activeFilters === 1 ? "" : "s"}
            </button>
          )}
        </div>
      </section>

      <div className="card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-5 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">{data?.title ?? "Register"}</h3>
            <p className="text-xs text-slate-500">
              {loading ? "Updating…" : `${data?.total ?? 0} record(s)`}
            </p>
          </div>
          <p className="text-xs text-slate-500">CSV cells are protected against spreadsheet formula injection.</p>
        </div>
        {loading && !data ? (
          <div className="space-y-3 p-5" role="status" aria-label="Loading report">
            {Array.from({ length: 6 }).map((_, index) => (
              <div key={index} className="h-4 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : preview.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="No records match these filters"
              description="Adjust the date range, department, owner or status, or clear the filters."
            />
          </div>
        ) : (
          <DataTable columns={data?.columns ?? []} rows={preview} minWidth={Math.max(720, (data?.columns.length ?? 0) * 130)} />
        )}
      </div>

      <p className="text-xs leading-relaxed text-slate-500">
        Exports include every matching record, not just the preview. Report access requires the
        Compliance reports permission, and each report is limited to your organisation.
      </p>
    </div>
  );
}
