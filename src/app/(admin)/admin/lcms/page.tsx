"use client";

import { useEffect, useState } from "react";
import { Alert, PageHeader, api } from "@/components/ui";
import { useToast } from "@/components/toast";

interface Company { id: string; name: string; active: boolean }
interface Sub {
  orgId: string;
  orgName: string;
  plan: string;
  status: string;
  currentPeriodEnd?: number | null;
  trialEndsAt?: number | null;
}

export default function AdminLcmsPage() {
  const toast = useToast();
  const [companies, setCompanies] = useState<Company[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [orgId, setOrgId] = useState("");
  const [plan, setPlan] = useState("lcms_starter");
  const [status, setStatus] = useState("active");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const d = await api<{ subscriptions: Sub[]; companies: Company[] }>("/api/admin/lcms");
      setCompanies(d.companies);
      setSubs(d.subscriptions);
      if (!orgId && d.companies[0]) setOrgId(d.companies[0].id);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load LCMS subscriptions");
    }
  }
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(action: "set" | "trial" | "paid" | "cancel" | "sync") {
    if (!orgId) return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/admin/lcms", { method: "POST", json: { orgId, action, plan, status } });
      toast.success("LCMS subscription updated");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not update the LCMS subscription");
    } finally { setBusy(false); }
  }

  const current = subs.find((s) => s.orgId === orgId);

  return (
    <div className="space-y-6">
      <PageHeader title="LCMS subscriptions" subtitle="Enable and manage the Legal Compliance module independently of Office Manager plans." />
      {error && <Alert kind="error">{error}</Alert>}

      <div className="card max-w-xl p-5">
        <label className="mb-1 block text-sm font-medium text-slate-700">Company</label>
        <select className="input" value={orgId} onChange={(e) => setOrgId(e.target.value)}>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label><span className="label">Plan</span><input className="input" value={plan} onChange={(e) => setPlan(e.target.value)} /></label>
          <label><span className="label">Status</span>
            <select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
              {["trial", "active", "past_due", "canceled"].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-primary" disabled={busy} onClick={() => act("set")}>Save subscription</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => act("sync")}>Sync module access</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => act("trial")}>Start 30-day trial</button>
          <button type="button" className="btn-secondary" disabled={busy} onClick={() => act("paid")}>Mark paid</button>
          <button type="button" className="btn-secondary text-red-600" disabled={busy} onClick={() => act("cancel")}>Cancel</button>
        </div>
        {current && (
          <p className="mt-4 text-sm text-slate-600">
            Current: <strong>{current.status}</strong> · {current.plan}
            {current.currentPeriodEnd ? ` · renews ${new Date(current.currentPeriodEnd).toLocaleDateString("en-GB")}` : ""}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Saving a subscription also adds the LCMS module keys to the company’s module cap. Existing
          users may need to refresh or sign in again before the sidebar updates. Role grants are
          managed separately under Roles &amp; permissions.
        </p>
      </div>

      <div className="card overflow-x-auto">
        <table className="table-base w-full">
          <thead><tr><th>Company</th><th>Plan</th><th>Status</th><th>Renewal</th></tr></thead>
          <tbody>
            {subs.length === 0 && <tr><td colSpan={4} className="py-6 text-center text-sm text-slate-500">No LCMS subscriptions yet.</td></tr>}
            {subs.map((s) => (
              <tr key={s.orgId}>
                <td className="text-sm font-medium text-slate-800">{s.orgName}</td>
                <td className="text-sm text-slate-600">{s.plan}</td>
                <td className="text-sm capitalize text-slate-600">{s.status}</td>
                <td className="text-sm text-slate-600">{s.currentPeriodEnd ? new Date(s.currentPeriodEnd).toLocaleDateString("en-GB") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
