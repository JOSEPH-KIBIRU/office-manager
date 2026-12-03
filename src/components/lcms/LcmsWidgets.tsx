"use client";

import { ReactNode } from "react";

export type Tone = "indigo" | "emerald" | "amber" | "red" | "slate";

const TONE_TEXT: Record<Tone, string> = {
  indigo: "text-indigo-700",
  emerald: "text-emerald-700",
  amber: "text-amber-700",
  red: "text-red-700",
  slate: "text-slate-900",
};

const TONE_BG: Record<Tone, string> = {
  indigo: "bg-indigo-50 text-indigo-700",
  emerald: "bg-emerald-50 text-emerald-700",
  amber: "bg-amber-50 text-amber-700",
  red: "bg-red-50 text-red-700",
  slate: "bg-slate-100 text-slate-700",
};

export function KpiCard({
  label,
  value,
  note,
  href,
  tone = "slate",
}: {
  label: string;
  value: number | string;
  note?: string;
  href?: string;
  tone?: Tone;
}) {
  const body = (
    <>
      <p className="text-sm font-medium text-slate-500">{label}</p>
      <p className={`mt-1 text-3xl font-bold ${TONE_TEXT[tone]}`}>{value}</p>
      {note && <p className="mt-1 text-xs leading-relaxed text-slate-500">{note}</p>}
    </>
  );
  if (href) {
    return (
      <a
        href={href}
        className="card block p-5 transition hover:border-indigo-200 hover:bg-indigo-50/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        {body}
      </a>
    );
  }
  return <div className="card p-5">{body}</div>;
}

export function ChartCard({
  title,
  subtitle,
  action,
  children,
  empty,
  className = "",
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  empty?: boolean;
  className?: string;
}) {
  return (
    <section className={`card p-5 ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
        </div>
        {action}
      </div>
      <div className="mt-4">
        {empty ? <EmptyState compact title="Nothing to show yet" description="Data will appear here once records are added." /> : children}
      </div>
    </section>
  );
}

export function EmptyState({
  title,
  description,
  action,
  compact = false,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`rounded-lg border border-dashed border-slate-200 text-center ${compact ? "px-4 py-6" : "px-6 py-10"}`}>
      <p className="text-sm font-medium text-slate-700">{title}</p>
      {description && <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-slate-500">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function LoadingSkeleton() {
  return (
    <div className="space-y-4" aria-label="Loading compliance command centre" role="status">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="card animate-pulse p-5">
            <div className="h-3 w-20 rounded bg-slate-200" />
            <div className="mt-3 h-8 w-12 rounded bg-slate-200" />
            <div className="mt-2 h-2 w-28 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="card animate-pulse p-5">
            <div className="h-3 w-32 rounded bg-slate-200" />
            <div className="mt-4 h-36 rounded bg-slate-100" />
          </div>
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <div key={index} className="card animate-pulse space-y-3 p-5">
            <div className="h-3 w-28 rounded bg-slate-200" />
            {Array.from({ length: 5 }).map((__, row) => (
              <div key={row} className="h-3 rounded bg-slate-100" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function RiskBadge({ band, score }: { band: string | null | undefined; score?: number | null }) {
  if (!band) {
    return <span className="badge bg-slate-100 text-slate-600">Not assessed</span>;
  }
  const cls =
    band === "red"
      ? "bg-red-100 text-red-700"
      : band === "amber"
        ? "bg-amber-100 text-amber-700"
        : "bg-emerald-100 text-emerald-700";
  return (
    <span className={`badge ${cls}`}>
      {band}
      {score != null ? ` · ${score}` : ""}
    </span>
  );
}

export function DueDateCell({ date, today }: { date: string | null | undefined; today?: string }) {
  if (!date) return <span className="text-slate-400">—</span>;
  const base = today ?? new Date().toISOString().slice(0, 10);
  const days = Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${base}T00:00:00Z`)) / (24 * 60 * 60 * 1000)
  );
  const tone =
    days < 0 ? "text-red-600" : days <= 14 ? "text-amber-600" : "text-slate-600";
  const note = days < 0 ? `${Math.abs(days)}d overdue` : days === 0 ? "Today" : `${days}d`;
  return (
    <span className={`whitespace-nowrap text-sm ${tone}`}>
      {date}
      <span className="ml-1 text-xs opacity-70">({note})</span>
    </span>
  );
}

export function DataTable({
  columns,
  rows,
  minWidth = 720,
  empty = "No records match these filters.",
}: {
  columns: string[];
  rows: ReactNode[][];
  minWidth?: number;
  empty?: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="table-base w-full" style={{ minWidth }}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className="py-10 text-center text-sm text-slate-500">
                {empty}
              </td>
            </tr>
          )}
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex} className="align-top text-sm text-slate-700">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function BarList({
  rows,
  empty = "No data yet.",
}: {
  rows: Array<{ label: string; value: number; detail?: string; tone?: Tone }>;
  empty?: string;
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  if (rows.length === 0) return <EmptyState compact title={empty} />;
  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div key={row.label}>
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="truncate font-medium text-slate-700">{row.label}</span>
            <span className="shrink-0 text-slate-500">{row.detail ?? row.value}</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full ${
                row.tone === "red"
                  ? "bg-red-500"
                  : row.tone === "amber"
                    ? "bg-amber-500"
                    : row.tone === "emerald"
                      ? "bg-emerald-500"
                      : "bg-indigo-500"
              }`}
              style={{ width: `${Math.round((row.value / max) * 100)}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

const SERIES = [
  { key: "obligations", label: "Obligations added", className: "fill-indigo-500" },
  { key: "actionsClosed", label: "Actions closed", className: "fill-emerald-500" },
  { key: "evidence", label: "Evidence linked", className: "fill-amber-500" },
] as const;

export function TrendBars({
  data,
}: {
  data: Array<{ month: string; label: string; obligations: number; actionsClosed: number; evidence: number }>;
}) {
  if (data.length === 0) return <EmptyState compact title="No trend data yet" />;
  const width = 520;
  const height = 190;
  const padding = { top: 12, right: 10, bottom: 28, left: 10 };
  const plotWidth = width - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const max = Math.max(1, ...data.flatMap((row) => [row.obligations, row.actionsClosed, row.evidence]));
  const groupWidth = plotWidth / data.length;
  const barWidth = Math.max(4, Math.min(14, (groupWidth - 14) / 3));
  const gap = 3;

  return (
    <div>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-52 w-full" role="img" aria-label="Six-month compliance trend">
        <line x1={padding.left} y1={height - padding.bottom} x2={width - padding.right} y2={height - padding.bottom} className="stroke-slate-200" />
        {data.map((row, groupIndex) => {
          const baseX = padding.left + groupIndex * groupWidth + (groupWidth - (barWidth * 3 + gap * 2)) / 2;
          return (
            <g key={row.month}>
              {SERIES.map((series, seriesIndex) => {
                const value = row[series.key];
                const barHeight = value === 0 ? 0 : Math.max(2, (value / max) * plotHeight);
                const x = baseX + seriesIndex * (barWidth + gap);
                return (
                  <rect
                    key={series.key}
                    x={x}
                    y={height - padding.bottom - barHeight}
                    width={barWidth}
                    height={barHeight}
                    rx={2}
                    className={series.className}
                  >
                    <title>{`${row.label}: ${value} ${series.label.toLowerCase()}`}</title>
                  </rect>
                );
              })}
              <text
                x={padding.left + groupIndex * groupWidth + groupWidth / 2}
                y={height - 8}
                textAnchor="middle"
                className="fill-slate-500 text-[11px]"
              >
                {row.label}
              </text>
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap gap-3 text-xs text-slate-500">
        {SERIES.map((series) => (
          <span key={series.key} className="inline-flex items-center gap-1.5">
            <span className={`inline-block h-2 w-2 rounded-full ${series.className.replace("fill-", "bg-")}`} />
            {series.label}
          </span>
        ))}
      </div>
    </div>
  );
}
