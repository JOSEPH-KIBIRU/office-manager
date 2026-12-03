"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, api } from "@/components/ui";
import { LoadingSkeleton } from "@/components/lcms/LcmsWidgets";
import { usePermissions } from "@/components/usePermissions";

interface RiskConfig {
  _id?: string;
  name: string;
  active: boolean;
  scaleMin: number;
  scaleMax: number;
  likelihoodLabels: string[];
  impactLabels: string[];
  greenMax: number;
  amberMax: number;
  version: number;
}

interface RiskConfigData {
  active: RiskConfig;
  activeId: string | null;
  configs: RiskConfig[];
  default: RiskConfig;
}

interface FormState {
  name: string;
  scaleMin: number;
  scaleMax: number;
  likelihoodLabels: string[];
  impactLabels: string[];
  greenMax: number;
  amberMax: number;
}

const DEFAULT_LIKELIHOOD = ["Rare", "Unlikely", "Possible", "Likely", "Almost certain"];
const DEFAULT_IMPACT = ["Negligible", "Minor", "Moderate", "Major", "Severe"];

function toForm(config: RiskConfig): FormState {
  return {
    name: config.name,
    scaleMin: config.scaleMin,
    scaleMax: config.scaleMax,
    likelihoodLabels: [...config.likelihoodLabels],
    impactLabels: [...config.impactLabels],
    greenMax: config.greenMax,
    amberMax: config.amberMax,
  };
}

function resize(labels: string[], size: number, fallback: string[]) {
  if (labels.length === size) return labels;
  if (labels.length > size) return labels.slice(0, size);
  return [...labels, ...fallback.slice(labels.length, size)];
}

function bandFor(score: number, greenMax: number, amberMax: number) {
  if (score <= greenMax) return "green";
  if (score <= amberMax) return "amber";
  return "red";
}

export default function LcmsRiskConfig() {
  const { can } = usePermissions();
  const canEdit = can("lcms-approve");
  const [data, setData] = useState<RiskConfigData | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    try {
      const result = await api<RiskConfigData>("/api/lcms/risk-config");
      setData(result);
      setForm(toForm(result.active));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the risk configuration");
    }
  }
  useEffect(() => {
    load();
  }, []);

  const size = form ? form.scaleMax - form.scaleMin + 1 : 5;
  const maxScore = size * size;

  const matrix = useMemo(() => {
    if (!form) return [];
    const rows: Array<{ score: number; band: string; likelihood: number; impact: number }> = [];
    for (let impact = form.scaleMax; impact >= form.scaleMin; impact -= 1) {
      const cells = [];
      for (let likelihood = form.scaleMin; likelihood <= form.scaleMax; likelihood += 1) {
        const score = (likelihood - form.scaleMin + 1) * (impact - form.scaleMin + 1);
        cells.push({ score, band: bandFor(score, form.greenMax, form.amberMax), likelihood, impact });
      }
      rows.push(cells as never);
    }
    return rows;
  }, [form]);

  function setScale(sizeValue: number) {
    if (!form) return;
    const nextSize = Math.min(10, Math.max(3, sizeValue));
    const scaleMax = form.scaleMin + nextSize - 1;
    setForm({
      ...form,
      scaleMax,
      likelihoodLabels: resize(form.likelihoodLabels, nextSize, DEFAULT_LIKELIHOOD),
      impactLabels: resize(form.impactLabels, nextSize, DEFAULT_IMPACT),
      greenMax: Math.min(form.greenMax, nextSize * nextSize - 1),
      amberMax: Math.min(form.amberMax, nextSize * nextSize),
    });
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!form || !data) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const id = await api<{ id: string }>("/api/lcms/risk-config", {
        method: "POST",
        json: {
          ...form,
          ...(data.activeId ? { id: data.activeId } : {}),
          active: true,
        },
      });
      setNotice("Risk configuration saved.");
      await load();
      return id;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the risk configuration");
    } finally {
      setSaving(false);
    }
  }

  async function activate(config: RiskConfig) {
    if (!config._id) return;
    try {
      await api(`/api/lcms/risk-config/${config._id}/activate`, { method: "POST" });
      setNotice("Risk configuration activated.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not activate the risk configuration");
    }
  }

  if (!data || !form) {
    if (error) return <Alert kind="error">{error}</Alert>;
    return <LoadingSkeleton />;
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Risk matrix configuration</h2>
          <p className="text-sm text-slate-500">
            Set the likelihood and impact scales used by the obligation register. Saving creates a
            new version; historical assessments keep the configuration they were scored against.
          </p>
        </div>
        <span className="badge bg-indigo-50 text-indigo-700">Active version {data.active.version}</span>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}
      {!canEdit && (
        <Alert kind="success">
          You can view the active risk matrix. Changing the configuration requires the Approve
          compliance records permission.
        </Alert>
      )}

      <div className="grid gap-5 lg:grid-cols-5">
        <form onSubmit={save} className="card space-y-4 p-5 lg:col-span-2">
          <label>
            <span className="label">Configuration name *</span>
            <input
              className="input"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label>
              <span className="label">Scale points</span>
              <select className="input" value={size} onChange={(e) => setScale(Number(e.target.value))}>
                {[3, 4, 5, 6, 7, 8, 9, 10].map((points) => (
                  <option key={points} value={points}>
                    {points} × {points}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="label">Green maximum score</span>
              <input
                type="number"
                min={1}
                max={maxScore - 1}
                className="input"
                value={form.greenMax}
                onChange={(e) => setForm({ ...form, greenMax: Number(e.target.value) })}
              />
            </label>
            <label>
              <span className="label">Amber maximum score</span>
              <input
                type="number"
                min={form.greenMax + 1}
                max={maxScore}
                className="input"
                value={form.amberMax}
                onChange={(e) => setForm({ ...form, amberMax: Number(e.target.value) })}
              />
            </label>
            <div className="rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-500">
              Scores above the amber maximum are red. Maximum score is {maxScore}.
            </div>
          </div>

          <div>
            <p className="label">Likelihood labels</p>
            <div className="space-y-2">
              {form.likelihoodLabels.map((label, index) => (
                <input
                  key={`likelihood-${index}`}
                  className="input"
                  value={label}
                  onChange={(e) => {
                    const next = [...form.likelihoodLabels];
                    next[index] = e.target.value;
                    setForm({ ...form, likelihoodLabels: next });
                  }}
                />
              ))}
            </div>
          </div>
          <div>
            <p className="label">Impact labels</p>
            <div className="space-y-2">
              {form.impactLabels.map((label, index) => (
                <input
                  key={`impact-${index}`}
                  className="input"
                  value={label}
                  onChange={(e) => {
                    const next = [...form.impactLabels];
                    next[index] = e.target.value;
                    setForm({ ...form, impactLabels: next });
                  }}
                />
              ))}
            </div>
          </div>
          <button type="submit" className="btn-primary w-full" disabled={saving || !canEdit}>
            {saving ? "Saving…" : "Save configuration"}
          </button>
        </form>

        <section className="card p-5 lg:col-span-3">
          <h3 className="text-sm font-semibold text-slate-900">Matrix preview</h3>
          <p className="mt-1 text-xs text-slate-500">
            Impact runs from highest to lowest; likelihood runs from lowest to highest.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-center text-xs">
              <thead>
                <tr>
                  <th className="p-2 text-left font-medium text-slate-500">Impact / Likelihood</th>
                  {form.likelihoodLabels.map((label) => (
                    <th key={label} className="max-w-24 p-2 font-medium text-slate-600">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    <th className="p-2 text-left font-medium text-slate-600">
                      {form.impactLabels[size - 1 - rowIndex]}
                    </th>
                    {(row as unknown as Array<{ score: number; band: string }>).map((cell, cellIndex) => (
                      <td key={cellIndex} className="p-1">
                        <span
                          className={`flex min-h-11 items-center justify-center rounded-md font-semibold ${
                            cell.band === "red"
                              ? "bg-red-100 text-red-700"
                              : cell.band === "amber"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-emerald-100 text-emerald-700"
                          }`}
                          title={`${cell.band} · score ${cell.score}`}
                        >
                          {cell.score}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded bg-emerald-500" /> Green ≤ {form.greenMax}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded bg-amber-500" /> Amber ≤ {form.amberMax}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded bg-red-500" /> Red above {form.amberMax}
            </span>
          </div>
        </section>
      </div>

      <section className="card p-5">
        <h3 className="text-sm font-semibold text-slate-900">Configuration history</h3>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base w-full min-w-[640px]">
            <thead>
              <tr>
                <th>Name</th>
                <th>Scale</th>
                <th>Thresholds</th>
                <th>Version</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.configs.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-sm text-slate-500">
                    The default 5 × 5 configuration is in use. Save a configuration to persist it.
                  </td>
                </tr>
              )}
              {data.configs.map((config) => (
                <tr key={config._id}>
                  <td className="text-sm font-medium text-slate-800">{config.name}</td>
                  <td className="text-sm text-slate-600">
                    {config.scaleMin}–{config.scaleMax}
                  </td>
                  <td className="text-sm text-slate-600">
                    Green ≤ {config.greenMax} · Amber ≤ {config.amberMax}
                  </td>
                  <td className="text-sm text-slate-600">v{config.version}</td>
                  <td className="text-sm">
                    {config.active ? (
                      <span className="badge bg-emerald-50 text-emerald-700">Active</span>
                    ) : (
                      <span className="badge bg-slate-100 text-slate-600">Inactive</span>
                    )}
                  </td>
                  <td className="text-right">
                    {!config.active && canEdit && (
                      <button
                        type="button"
                        className="btn-secondary btn-xs"
                        onClick={() => activate(config)}
                      >
                        Activate
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
