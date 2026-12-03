"use client";

import { useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";

interface Overview {
  licences: { total: number; expired: number; expiring: number };
  policies: { total: number; dueReview: number; draft: number };
  risks: { total: number; red: number; amber: number; green: number; nonCompliant: number };
  audits: { total: number; open: number };
  findings: { total: number; open: number; overdue: number };
  actions: { total: number; open: number };
  activity: Array<{ id: string; actor: string; summary: string; createdAt: number }>;
}

const LINKS: Array<{ key: string; label: string; href: string }> = [
  { key: "licences", label: "Licences", href: "/lcms?tab=licences" },
  { key: "policies", label: "Policies", href: "/lcms?tab=policies" },
  { key: "risks", label: "Risk matrix", href: "/lcms?tab=risks" },
  { key: "audits", label: "Audits", href: "/lcms?tab=audits" },
];

export default function LcmsOverview() {
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Overview>("/api/lcms/overview")
      .then(setData)
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load the LCMS overview"));
  }, []);

  if (error) return <Alert kind="error">{error}</Alert>;
  if (!data) return <p className="text-sm text-slate-500">Loading compliance overview…</p>;

  const cards = [
    {
      label: "Licences",
      value: data.licences.total,
      note: `${data.licences.expiring} expiring soon · ${data.licences.expired} expired`,
      href: "/lcms?tab=licences",
      tone: data.licences.expired > 0 ? "text-red-600" : data.licences.expiring > 0 ? "text-amber-600" : "text-emerald-600",
    },
    {
      label: "Policies",
      value: data.policies.total,
      note: `${data.policies.dueReview} reviews due · ${data.policies.draft} in draft/review`,
      href: "/lcms?tab=policies",
      tone: data.policies.dueReview > 0 ? "text-amber-600" : "text-emerald-600",
    },
    {
      label: "Red risks",
      value: data.risks.red,
      note: `${data.risks.amber} amber · ${data.risks.green} green`,
      href: "/lcms?tab=risks",
      tone: data.risks.red > 0 ? "text-red-600" : data.risks.amber > 0 ? "text-amber-600" : "text-emerald-600",
    },
    {
      label: "Open findings",
      value: data.findings.open,
      note: `${data.findings.overdue} overdue · ${data.actions.open} open actions`,
      href: "/lcms?tab=audits",
      tone: data.findings.overdue > 0 ? "text-red-600" : data.findings.open > 0 ? "text-amber-600" : "text-emerald-600",
    },
  ];

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => (
          <a key={card.label} href={card.href} className="card p-5 transition hover:border-indigo-200 hover:bg-indigo-50/30">
            <p className="text-sm font-medium text-slate-500">{card.label}</p>
            <p className={`mt-1 text-3xl font-bold ${card.tone}`}>{card.value}</p>
            <p className="mt-1 text-xs text-slate-500">{card.note}</p>
          </a>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-slate-900">Compliance health</h2>
          <div className="mt-4 space-y-3">
            {[
              ["Green", data.risks.green, "bg-emerald-500"],
              ["Amber", data.risks.amber, "bg-amber-500"],
              ["Red", data.risks.red, "bg-red-500"],
            ].map(([label, value, color]) => {
              const total = Math.max(1, data.risks.total);
              const pct = Math.round((Number(value) / total) * 100);
              return (
                <div key={String(label)}>
                  <div className="flex justify-between text-xs text-slate-600">
                    <span>{label}</span>
                    <span>{value} item(s)</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                    <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-xs text-slate-500">
            {data.risks.total === 0
              ? "Add compliance obligations to start the risk matrix."
              : `${data.risks.nonCompliant} item(s) currently marked non-compliant.`}
          </p>
        </div>

        <div className="card p-5">
          <h2 className="text-sm font-semibold text-slate-900">Recent compliance activity</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {(data.activity ?? []).map((a) => (
              <li key={a.id} className="py-2">
                <p className="text-sm text-slate-700">{a.summary}</p>
                <p className="text-xs text-slate-500">
                  {a.actor} · {new Date(a.createdAt).toLocaleDateString("en-GB")}
                </p>
              </li>
            ))}
            {(data.activity ?? []).length === 0 && (
              <li className="py-2 text-sm text-slate-500">No compliance activity yet.</li>
            )}
          </ul>
        </div>
      </div>

      <div>
        <div className="card p-5">
          <h2 className="text-sm font-semibold text-slate-900">Quick actions</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {LINKS.map((link) => (
              <a
                key={link.key}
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
        </div>
      </div>
    </div>
  );
}
