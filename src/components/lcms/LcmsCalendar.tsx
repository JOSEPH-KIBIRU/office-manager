"use client";

import { useEffect, useState } from "react";
import { Alert, api } from "@/components/ui";

interface Event {
  id: string;
  type: string;
  title: string;
  date: string;
  status: string;
  href: string;
}

function monthBounds(offset: number) {
  const d = new Date();
  const from = new Date(d.getFullYear(), d.getMonth() + offset, 1);
  const to = new Date(d.getFullYear(), d.getMonth() + offset + 1, 0);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
    label: from.toLocaleDateString("en-GB", { month: "long", year: "numeric" }),
  };
}

export default function LcmsCalendar() {
  const [offset, setOffset] = useState(0);
  const [events, setEvents] = useState<Event[]>([]);
  const [label, setLabel] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const b = monthBounds(offset);
    setLabel(b.label);
    api<{ events: Event[] }>(`/api/lcms/calendar?from=${b.from}&to=${b.to}`)
      .then((d) => setEvents(d.events))
      .catch((e) => setError(e instanceof Error ? e.message : "Could not load the calendar"));
  }, [offset]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Compliance calendar</h2>
          <p className="text-sm text-slate-500">Licence expiries, policy reviews, obligations and audits.</p>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-secondary btn-xs" onClick={() => setOffset((o) => o - 1)}>Previous</button>
          <span className="min-w-36 text-center text-sm font-semibold text-slate-700">{label}</span>
          <button type="button" className="btn-secondary btn-xs" onClick={() => setOffset((o) => o + 1)}>Next</button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <div className="card overflow-x-auto">
        <table className="table-base w-full min-w-[700px]">
          <thead><tr><th>Date</th><th>Type</th><th>Item</th><th>Status</th><th /></tr></thead>
          <tbody>
            {events.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-sm text-slate-500">Nothing due this month.</td></tr>}
            {events.map((e) => (
              <tr key={`${e.type}:${e.id}:${e.date}`}>
                <td className="whitespace-nowrap text-sm font-medium text-slate-800">{e.date}</td>
                <td className="text-sm capitalize text-slate-600">{e.type}</td>
                <td className="text-sm text-slate-700">{e.title}</td>
                <td className="text-sm text-slate-600">{e.status.replace(/_/g, " ")}</td>
                <td className="text-right"><a href={e.href} className="btn-secondary btn-xs">Open</a></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
