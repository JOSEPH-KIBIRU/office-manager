"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, api } from "@/components/ui";
import {
  BarList,
  ChartCard,
  DueDateCell,
  EmptyState,
  KpiCard,
  LoadingSkeleton,
  TrendBars,
} from "@/components/lcms/LcmsWidgets";

interface CommandCentre {
  generatedAt: number;
  today: string;
  departments: Array<{ id: string; name: string }>;
  people: Array<{ id: string; name: string }>;
  kpis: {
    obligations: {
      total: number;
      compliant: number;
      atRisk: number;
      nonCompliant: number;
      notAssessed: number;
      overdue: number;
      dueSoon: number;
    };
    licences: { total: number; expired: number; expiring: number; active: number };
    policies: { total: number; dueReview: number; draft: number; published: number };
    audits: { total: number; open: number };
    findings: { total: number; open: number; overdue: number };
    actions: { total: number; open: number; overdue: number; completed: number };
    evidence: { total: number; pending: number; accepted: number; rejected: number };
  };
  risk: { green: number; amber: number; red: number; unrated: number };
  obligationsByDepartment: Array<{
    id: string | null;
    name: string;
    total: number;
    red: number;
    overdue: number;
  }>;
  obligationsByStatus: Array<{ status: string; count: number }>;
  workload: Array<{
    id: string | null;
    name: string;
    open: number;
    overdue: number;
    obligations: number;
  }>;
  trend: Array<{
    month: string;
    label: string;
    obligations: number;
    actionsClosed: number;
    evidence: number;
  }>;
  upcoming: Array<{
    id: string;
    type: string;
    title: string;
    dueDate: string;
    daysLeft: number;
    ownerName: string | null;
    status: string;
    tab: string;
  }>;
  attention: Array<{
    id: string;
    type: string;
    title: string;
    reason: string;
    dueDate: string | null;
    tab: string;
    tone: "red" | "amber";
  }>;
  activity: Array<{ id: string; actor: string; summary: string; createdAt: number }>;
}

interface Filters {
  from: string;
  to: string;
  departmentId: string;
  ownerPersonId: string;
  band: string;
  obligationStatus: string;
}

const EMPTY_FILTERS: Filters = {
  from: "",
  to: "",
  departmentId: "",
  ownerPersonId: "",
  band: "",
  obligationStatus: "",
};

const QUICK_LINKS = [
  { label: "Add an obligation", href: "/lcms?tab=risks" },
  { label: "Licences & permits", href: "/lcms?tab=licences" },
  { label: "Policies", href: "/lcms?tab=policies" },
  { label: "Documents", href: "/lcms?tab=documents" },
  { label: "Evidence", href: "/lcms?tab=evidence" },
  { label: "Audits & actions", href: "/lcms?tab=audits" },
  { label: "Reports", href: "/lcms?tab=reports" },
  { label: "Notifications", href: "/lcms?tab=notifications" },
];

function label(value: string) {
  return value.replace(/_/g, " ");
}

function filterCount(filters: Filters) {
  return Object.values(filters).filter(Boolean).length;
}

export default function LcmsOverview() {
  const [data, setData] = useState<CommandCentre | null>(null);
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // Read dashboard filters from the URL once. The workspace already preserves
  // the active tab, so filters can be deep-linked without losing the section.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl: Filters = {
        from: params.get("from") ?? "",
        to: params.get("to") ?? "",
        departmentId: params.get("departmentId") ?? "",
        ownerPersonId: params.get("ownerPersonId") ?? "",
        band: params.get("band") ?? "",
        obligationStatus: params.get("obligationStatus") ?? "",
      };
      if (Object.values(fromUrl).some(Boolean)) setFilters(fromUrl);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    let ignore = false;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value) params.set(key, value);
    }
    const query = params.toString();
    api<CommandCentre>(`/api/lcms/command-centre${query ? `?${query}` : ""}`)
      .then((result) => {
        if (!ignore) setData(result);
      })
      .catch((e) => {
        if (!ignore) setError(e instanceof Error ? e.message : "Could not load the compliance command centre");
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });
    return () => {
      ignore = true;
    };
  }, [filters, reloadKey]);

  function update(next: Partial<Filters>) {
    const merged = { ...filters, ...next };
    setFilters(merged);
    try {
      const url = new URL(window.location.href);
      for (const [key, value] of Object.entries(merged)) {
        if (value) url.searchParams.set(key, value);
        else url.searchParams.delete(key);
      }
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* ignore */
    }
  }

  function clear() {
    setFilters(EMPTY_FILTERS);
    try {
      const url = new URL(window.location.href);
      for (const key of Object.keys(EMPTY_FILTERS)) url.searchParams.delete(key);
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* ignore */
    }
  }

  const riskRows = useMemo(() => {
    if (!data) return [];
    return [
      { label: "Green", value: data.risk.green, tone: "emerald" as const },
      { label: "Amber", value: data.risk.amber, tone: "amber" as const },
      { label: "Red", value: data.risk.red, tone: "red" as const },
      { label: "Not assessed", value: data.risk.unrated, tone: "slate" as const },
    ];
  }, [data]);

  if (!data && loading) return <LoadingSkeleton />;
  if (!data) return <Alert kind="error">{error ?? "No compliance data returned."}</Alert>;

  const k = data.kpis;
  const activeFilters = filterCount(filters);
  const obligationTone =
    k.obligations.nonCompliant > 0 || k.obligations.overdue > 0
      ? "red"
      : k.obligations.atRisk > 0
        ? "amber"
        : "emerald";
  const licenceTone = k.licences.expired > 0 ? "red" : k.licences.expiring > 0 ? "amber" : "emerald";
  const policyTone = k.policies.dueReview > 0 ? "amber" : "emerald";
  const actionTone = k.actions.overdue > 0 ? "red" : k.actions.open > 0 ? "amber" : "emerald";
  const riskTone = data.risk.red > 0 ? "red" : data.risk.amber > 0 ? "amber" : "emerald";
  const evidenceTone = k.evidence.pending > 0 ? "amber" : "emerald";

  return (
    <div
      className="space-y-5 rounded-3xl bg-gradient-to-b from-indigo-50/70 via-white to-emerald-50/40 p-3 sm:p-4"
      aria-busy={loading}
    >
      {error && <Alert kind="error">{error}</Alert>}

      <section className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-600 via-violet-600 to-sky-500 px-5 py-5 text-white shadow-lg shadow-indigo-200/60">
        <span className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-white/10 blur-2xl" aria-hidden="true" />
        <span className="pointer-events-none absolute -bottom-20 left-1/3 h-40 w-40 rounded-full bg-fuchsia-300/20 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-indigo-100">
              Compliance command centre
            </p>
            <h2 className="mt-1 text-xl font-bold">A clearer view of compliance</h2>
            <p className="mt-1 max-w-2xl text-sm text-indigo-100">
              Filtered compliance health, workload and upcoming deadlines across every register.
            </p>
          </div>
          <div className="flex flex-col items-end gap-2 text-xs text-indigo-100">
            {loading && <span className="animate-pulse">Updating…</span>}
            <span className="rounded-full bg-white/15 px-3 py-1">
              Updated {new Date(data.generatedAt).toLocaleTimeString("en-GB")}
            </span>
            <button
              type="button"
              className="rounded-lg bg-white/15 px-3 py-1.5 font-medium text-white transition hover:bg-white/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              onClick={() => setReloadKey((n) => n + 1)}
            >
              Refresh
            </button>
          </div>
        </div>
      </section>

      <section
        className="card overflow-hidden border-amber-100 bg-gradient-to-br from-amber-50 via-white to-rose-50"
        aria-label="AI quick actions"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-100/80 bg-gradient-to-r from-amber-100/70 to-rose-100/50 px-5 py-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Let AI do the first pass</p>
            <p className="text-xs text-slate-500">
              Import a policy, extract obligations from a regulation, or ask for a short compliance brief.
              You review everything before it is saved.
            </p>
          </div>
          <span className="badge bg-white/80 text-amber-700 ring-1 ring-amber-200">
            Human review required
          </span>
        </div>
        <div className="grid gap-2 p-3 sm:grid-cols-3">
          <a
            href="/lcms?tab=ai&mode=policy"
            className="rounded-lg border border-indigo-200 bg-white px-3 py-2.5 text-sm font-medium text-indigo-700 transition hover:bg-indigo-50"
          >
            Import a policy with AI
          </a>
          <a
            href="/lcms?tab=ai&mode=obligations"
            className="rounded-lg border border-emerald-200 bg-white px-3 py-2.5 text-sm font-medium text-emerald-700 transition hover:bg-emerald-50"
          >
            Extract obligations
          </a>
          <a
            href="/lcms?tab=ai&mode=brief"
            className="rounded-lg border border-amber-200 bg-white px-3 py-2.5 text-sm font-medium text-amber-700 transition hover:bg-amber-50"
          >
            Get an AI compliance brief
          </a>
        </div>
      </section>

      <section className="card bg-gradient-to-br from-sky-50/70 via-white to-indigo-50/60 p-4" aria-label="Dashboard filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <label>
            <span className="label">From</span>
            <input
              type="date"
              className="input"
              value={filters.from}
              onChange={(e) => update({ from: e.target.value })}
            />
          </label>
          <label>
            <span className="label">To</span>
            <input
              type="date"
              className="input"
              value={filters.to}
              onChange={(e) => update({ to: e.target.value })}
            />
          </label>
          <label>
            <span className="label">Department</span>
            <select
              className="input"
              value={filters.departmentId}
              onChange={(e) => update({ departmentId: e.target.value })}
            >
              <option value="">All departments</option>
              {data.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Owner</span>
            <select
              className="input"
              value={filters.ownerPersonId}
              onChange={(e) => update({ ownerPersonId: e.target.value })}
            >
              <option value="">All owners</option>
              {data.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Risk band</span>
            <select className="input" value={filters.band} onChange={(e) => update({ band: e.target.value })}>
              <option value="">All bands</option>
              <option value="green">Green</option>
              <option value="amber">Amber</option>
              <option value="red">Red</option>
            </select>
          </label>
          <label>
            <span className="label">Obligation status</span>
            <select
              className="input"
              value={filters.obligationStatus}
              onChange={(e) => update({ obligationStatus: e.target.value })}
            >
              <option value="">All statuses</option>
              {["not_assessed", "compliant", "at_risk", "non_compliant"].map((status) => (
                <option key={status} value={status}>
                  {label(status)}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <p>
            Status and risk-band filters apply to obligations and licence risk. Date filters apply
            to due, review and expiry dates.
          </p>
          {activeFilters > 0 && (
            <button type="button" className="btn-secondary btn-xs" onClick={clear}>
              Clear {activeFilters} filter{activeFilters === 1 ? "" : "s"}
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <KpiCard
          label="Obligations"
          value={k.obligations.total}
          note={`${k.obligations.compliant} compliant · ${k.obligations.atRisk} at risk · ${k.obligations.nonCompliant} non-compliant`}
          href="/lcms?tab=risks"
          tone={obligationTone}
        />
        <KpiCard
          label="Licences"
          value={k.licences.total}
          note={`${k.licences.expiring} expiring · ${k.licences.expired} expired`}
          href="/lcms?tab=licences"
          tone={licenceTone}
        />
        <KpiCard
          label="Policy reviews due"
          value={k.policies.dueReview}
          note={`${k.policies.total} policies · ${k.policies.draft} in draft/review`}
          href="/lcms?tab=policies"
          tone={policyTone}
        />
        <KpiCard
          label="Open actions"
          value={k.actions.open}
          note={`${k.actions.overdue} overdue · ${k.actions.completed} closed`}
          href="/lcms?tab=audits"
          tone={actionTone}
        />
        <KpiCard
          label="Red risks"
          value={data.risk.red}
          note={`${data.risk.amber} amber · ${data.risk.green} green · ${data.risk.unrated} unrated`}
          href="/lcms?tab=risks"
          tone={riskTone}
        />
        <KpiCard
          label="Evidence to review"
          value={k.evidence.pending}
          note={`${k.evidence.accepted} accepted · ${k.evidence.rejected} rejected`}
          href="/lcms?tab=evidence"
          tone={evidenceTone}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Risk profile" subtitle="Filtered obligations by risk band" tone="red" empty={k.obligations.total === 0}>
          <BarList rows={riskRows} empty="No obligations in this view." />
        </ChartCard>
        <ChartCard
          title="Obligations by department"
          subtitle="Largest compliance workloads"
          tone="indigo"
          empty={data.obligationsByDepartment.length === 0}
        >
          <BarList
            rows={data.obligationsByDepartment.slice(0, 6).map((row) => ({
              label: row.name,
              value: row.total,
              detail: `${row.total} · ${row.red} red · ${row.overdue} overdue`,
              tone: row.overdue > 0 ? "red" : row.red > 0 ? "amber" : "indigo",
            }))}
            empty="No obligations in this view."
          />
        </ChartCard>
        <ChartCard title="Obligation status" subtitle="Current compliance position" tone="emerald" empty={data.obligationsByStatus.length === 0}>
          <BarList
            rows={data.obligationsByStatus.map((row) => ({
              label: label(row.status),
              value: row.count,
              detail: String(row.count),
              tone:
                row.status === "non_compliant"
                  ? "red"
                  : row.status === "at_risk"
                    ? "amber"
                    : row.status === "compliant"
                      ? "emerald"
                      : "indigo",
            }))}
            empty="No obligations in this view."
          />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Compliance trend"
          subtitle={`New obligations, closed actions and evidence over ${data.trend.length} months`}
          className="lg:col-span-2"
          tone="indigo"
          empty={data.trend.every((row) => row.obligations + row.actionsClosed + row.evidence === 0)}
        >
          <TrendBars data={data.trend} />
        </ChartCard>

        <ChartCard title="Upcoming deadlines" subtitle="Next 60 days" tone="amber" empty={data.upcoming.length === 0}>
          {data.upcoming.length === 0 ? (
            <EmptyState compact title="No upcoming deadlines" description="Nothing is due in the next 60 days for this view." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.upcoming.map((item) => (
                <li key={`${item.type}-${item.id}-${item.dueDate}`} className="py-2.5 first:pt-0 last:pb-0">
                  <a href={`/lcms?tab=${item.tab}`} className="block rounded transition hover:bg-slate-50">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">{item.title}</p>
                        <p className="text-xs text-slate-500">
                          {item.type}
                          {item.ownerName ? ` · ${item.ownerName}` : ""}
                        </p>
                      </div>
                      <DueDateCell date={item.dueDate} today={data.today} />
                    </div>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard
          title="Needs attention"
          subtitle="Overdue, expiring and high-risk items"
          className="lg:col-span-2"
          tone="red"
          empty={data.attention.length === 0}
        >
          {data.attention.length === 0 ? (
            <EmptyState compact title="Nothing needs attention" description="No overdue, expiring or red-risk items in this view." />
          ) : (
            <ul className="divide-y divide-slate-100">
              {data.attention.map((item) => (
                <li key={`${item.type}-${item.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0 last:pb-0">
                  <a href={`/lcms?tab=${item.tab}`} className="flex min-w-0 items-start gap-3 rounded transition hover:bg-slate-50">
                    <span
                      className={`mt-1.5 inline-block h-2 w-2 shrink-0 rounded-full ${
                        item.tone === "red" ? "bg-red-500" : "bg-amber-500"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-slate-800">{item.title}</span>
                      <span className="block text-xs text-slate-500">
                        {item.type} · {item.reason}
                      </span>
                    </span>
                  </a>
                  {item.dueDate ? <DueDateCell date={item.dueDate} today={data.today} /> : null}
                </li>
              ))}
            </ul>
          )}
        </ChartCard>

        <ChartCard title="Workload" subtitle="Open actions and owned obligations" tone="emerald" empty={data.workload.length === 0}>
          <BarList
            rows={data.workload.map((row) => ({
              label: row.name,
              value: row.open + row.obligations,
              detail: `${row.open} actions · ${row.obligations} obligations${row.overdue ? ` · ${row.overdue} overdue` : ""}`,
              tone: row.overdue > 0 ? "red" : row.open > 0 ? "amber" : "indigo",
            }))}
            empty="No open actions or owned obligations."
          />
        </ChartCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Recent compliance activity" subtitle="Latest changes recorded in the audit trail" className="lg:col-span-2" tone="indigo">
          <ul className="divide-y divide-slate-100">
            {data.activity.map((item) => (
              <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                <p className="text-sm text-slate-700">{item.summary}</p>
                <p className="text-xs text-slate-500">
                  {item.actor} · {new Date(item.createdAt).toLocaleString("en-GB")}
                </p>
              </li>
            ))}
            {data.activity.length === 0 && (
              <li className="py-2 text-sm text-slate-500">No compliance activity yet.</li>
            )}
          </ul>
        </ChartCard>

        <ChartCard title="Quick actions" subtitle="Jump to a register" tone="amber">
          <div className="grid gap-2">
            {QUICK_LINKS.map((link) => (
              <a
                key={link.href}
                href={link.href}
                className="rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-medium text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50"
              >
                {link.label}
              </a>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-slate-500">
            LCMS access is controlled separately from core Office Manager billing. Ask your director
            about role grants for compliance officers, auditors and approvers.
          </p>
        </ChartCard>
      </div>
    </div>
  );
}
