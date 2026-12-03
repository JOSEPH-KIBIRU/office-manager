"use client";

import { useEffect, useMemo, useState } from "react";
import { Alert, Modal, api } from "@/components/ui";

interface Rule {
  _id: string;
  name: string;
  entityType: string;
  leadDays: number;
  escalateAfterDays: number;
  channels: string[];
  recipientRoles: string[];
  recipientPersonIds: string[];
  escalationRoles: string[];
  escalationPersonIds: string[];
  active: boolean;
}

interface Person {
  _id: string;
  name: string;
  active: boolean;
}

interface LogRow {
  _id: string;
  entityType: string;
  kind: string;
  channel: string;
  recipient: string;
  ruleName: string | null;
  level: string | null;
  attempt: number | null;
  sentAt: number;
  status: string;
  error: string | null;
}

interface LogData {
  rows: LogRow[];
  pending: number;
  failed: number;
}

const ROLES = ["admin", "manager", "secretary", "employee"];
const CHANNELS = [
  { key: "email", label: "Email" },
  { key: "sms", label: "SMS" },
  { key: "in_app", label: "In-app" },
];
const ENTITIES = [
  { key: "all", label: "All deadlines" },
  { key: "licence", label: "Licences" },
  { key: "policy", label: "Policies" },
  { key: "obligation", label: "Obligations" },
  { key: "action", label: "Actions" },
  { key: "finding", label: "Findings" },
  { key: "audit", label: "Audits" },
];

const EMPTY = {
  id: "",
  name: "",
  entityType: "all",
  leadDays: 30,
  escalateAfterDays: 7,
  channels: ["email", "in_app"] as string[],
  recipientRoles: ["admin"] as string[],
  recipientPersonIds: [] as string[],
  escalationRoles: ["admin"] as string[],
  escalationPersonIds: [] as string[],
  active: true,
};

function toggle(list: string[], value: string) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

function friendly(value: string) {
  return value.replace(/_/g, " ");
}

export default function LcmsNotifications() {
  const [rules, setRules] = useState<Rule[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [log, setLog] = useState<LogData>({ rows: [], pending: 0, failed: 0 });
  const [form, setForm] = useState(EMPTY);
  const [modal, setModal] = useState(false);
  const [testOpen, setTestOpen] = useState(false);
  const [testEmail, setTestEmail] = useState(true);
  const [testSms, setTestSms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [ruleResult, peopleResult, logResult] = await Promise.all([
        api<{ rows: Rule[] }>("/api/lcms/notifications/rules"),
        api<{ rows: Person[] }>("/api/lcms/people"),
        api<LogData>("/api/lcms/notifications/log"),
      ]);
      setRules(ruleResult.rows);
      setPeople(peopleResult.rows.filter((person) => person.active));
      setLog(logResult);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load notification settings");
    }
  }
  useEffect(() => {
    load();
  }, []);

  const roleOptions = useMemo(() => ROLES, []);

  function openNew() {
    setForm(EMPTY);
    setModal(true);
  }

  function openEdit(rule: Rule) {
    setForm({
      id: rule._id,
      name: rule.name,
      entityType: rule.entityType,
      leadDays: rule.leadDays,
      escalateAfterDays: rule.escalateAfterDays,
      channels: [...rule.channels],
      recipientRoles: [...rule.recipientRoles],
      recipientPersonIds: [...rule.recipientPersonIds],
      escalationRoles: [...rule.escalationRoles],
      escalationPersonIds: [...rule.escalationPersonIds],
      active: rule.active,
    });
    setModal(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await api("/api/lcms/notifications/rules", {
        method: "POST",
        json: {
          ...form,
          ...(form.id ? { id: form.id } : {}),
        },
      });
      setModal(false);
      setNotice(form.id ? "Notification rule updated." : "Notification rule created.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save the notification rule");
    } finally {
      setBusy(false);
    }
  }

  async function disable(rule: Rule) {
    if (!window.confirm(`Disable "${rule.name}"?`)) return;
    try {
      await api(`/api/lcms/notifications/rules/${rule._id}`, { method: "DELETE" });
      setNotice("Notification rule disabled.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not disable the rule");
    }
  }

  async function seedDefault() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/lcms/notifications/rules/default", { method: "POST" });
      await load();
      setNotice("Default notification rule created.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not create the default rule");
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const channels = [...(testEmail ? ["email"] : []), ...(testSms ? ["sms"] : [])];
      const result = await api<{ inApp: boolean; emailSent: boolean; smsSent: boolean }>(
        "/api/lcms/notifications/test",
        { method: "POST", json: { channels } }
      );
      setNotice(
        `Test sent: in-app${result.emailSent ? ", email" : ""}${result.smsSent ? ", SMS" : ""}.`
      );
      setTestOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send the test notification");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">Notifications &amp; escalation</h2>
          <p className="text-sm text-slate-500">
            Choose who is reminded about deadlines, how they are contacted, and when overdue items
            escalate.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => setTestOpen(true)} disabled={busy}>
            Send test
          </button>
          <button type="button" className="btn-primary" onClick={openNew}>
            + Notification rule
          </button>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="success">{notice}</Alert>}

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="card bg-gradient-to-br from-indigo-50 to-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Rules</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{rules.filter((rule) => rule.active).length}</p>
          <p className="text-xs text-slate-500">active</p>
        </div>
        <div className="card bg-gradient-to-br from-amber-50 to-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-600">Pending</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{log.pending}</p>
          <p className="text-xs text-slate-500">queued deliveries</p>
        </div>
        <div className="card bg-gradient-to-br from-rose-50 to-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-rose-600">Needs attention</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{log.failed}</p>
          <p className="text-xs text-slate-500">failed deliveries</p>
        </div>
      </div>

      {rules.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm font-medium text-slate-800">No notification rules yet</p>
          <p className="mx-auto mt-1 max-w-lg text-xs text-slate-500">
            Create a default reminder rule for all compliance deadlines, then adjust it to suit your
            team.
          </p>
          <button type="button" className="btn-primary mt-4" onClick={seedDefault} disabled={busy}>
            Create default rule
          </button>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table-base w-full min-w-[1000px]">
            <thead>
              <tr>
                <th>Rule</th>
                <th>Applies to</th>
                <th>Reminder</th>
                <th>Channels</th>
                <th>Recipients</th>
                <th>Escalation</th>
                <th>Status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule._id}>
                  <td className="text-sm font-medium text-slate-800">{rule.name}</td>
                  <td className="text-sm capitalize text-slate-600">{friendly(rule.entityType)}</td>
                  <td className="text-sm text-slate-600">{rule.leadDays} days before</td>
                  <td className="text-sm capitalize text-slate-600">
                    {rule.channels.map((channel) => friendly(channel)).join(", ")}
                  </td>
                  <td className="text-sm text-slate-600">
                    {rule.recipientRoles.join(", ") || "—"}
                    {rule.recipientPersonIds.length > 0
                      ? ` + ${rule.recipientPersonIds.length} person(s)`
                      : ""}
                  </td>
                  <td className="text-sm text-slate-600">
                    {rule.escalateAfterDays === 0
                      ? "Immediately overdue"
                      : `${rule.escalateAfterDays} days overdue`}
                  </td>
                  <td className="text-sm">
                    {rule.active ? (
                      <span className="badge bg-emerald-50 text-emerald-700">Active</span>
                    ) : (
                      <span className="badge bg-slate-100 text-slate-600">Disabled</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap text-right">
                    <button type="button" className="btn-secondary btn-xs" onClick={() => openEdit(rule)}>
                      Edit
                    </button>
                    {rule.active && (
                      <button
                        type="button"
                        className="btn-secondary btn-xs ml-1 text-red-600"
                        onClick={() => disable(rule)}
                      >
                        Disable
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Delivery log</h3>
            <p className="text-xs text-slate-500">
              Recent email, SMS and in-app attempts. Failed deliveries retry automatically.
            </p>
          </div>
          <button type="button" className="btn-secondary btn-xs" onClick={load} disabled={busy}>
            Refresh
          </button>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="table-base w-full min-w-[820px]">
            <thead>
              <tr>
                <th>When</th>
                <th>Rule</th>
                <th>Level</th>
                <th>Channel</th>
                <th>Recipient</th>
                <th>Attempt</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {log.rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-sm text-slate-500">
                    No deliveries attempted yet.
                  </td>
                </tr>
              )}
              {log.rows.map((row) => (
                <tr key={row._id}>
                  <td className="whitespace-nowrap text-xs text-slate-600">
                    {new Date(row.sentAt).toLocaleString("en-GB")}
                  </td>
                  <td className="text-sm text-slate-600">{row.ruleName || "—"}</td>
                  <td className="text-sm capitalize text-slate-600">{row.level || row.kind}</td>
                  <td className="text-sm capitalize text-slate-600">{friendly(row.channel)}</td>
                  <td className="text-sm text-slate-600">{row.recipient}</td>
                  <td className="text-sm text-slate-600">{row.attempt ?? "—"}</td>
                  <td className="text-sm">
                    <span
                      className={`badge ${
                        row.status === "sent"
                          ? "bg-emerald-50 text-emerald-700"
                          : row.status === "failed"
                            ? "bg-red-50 text-red-700"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {row.status}
                    </span>
                    {row.error && <p className="mt-1 max-w-56 text-xs text-red-600">{row.error}</p>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {modal && (
        <Modal title={form.id ? "Edit notification rule" : "New notification rule"} onClose={() => setModal(false)} size="lg">
          <form onSubmit={save} className="space-y-4">
            <label>
              <span className="label">Rule name *</span>
              <input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                <span className="label">Applies to</span>
                <select className="input" value={form.entityType} onChange={(e) => setForm({ ...form, entityType: e.target.value })}>
                  {ENTITIES.map((entity) => <option key={entity.key} value={entity.key}>{entity.label}</option>)}
                </select>
              </label>
              <label>
                <span className="label">Remind before (days)</span>
                <input type="number" min={1} max={365} className="input" value={form.leadDays} onChange={(e) => setForm({ ...form, leadDays: Number(e.target.value) })} />
              </label>
              <label>
                <span className="label">Escalate after (days overdue)</span>
                <input type="number" min={0} max={180} className="input" value={form.escalateAfterDays} onChange={(e) => setForm({ ...form, escalateAfterDays: Number(e.target.value) })} />
              </label>
              <label className="flex items-center gap-2 pt-6 text-sm text-slate-700">
                <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
                Active
              </label>
            </div>

            <div>
              <p className="label">Channels</p>
              <div className="flex flex-wrap gap-3">
                {CHANNELS.map((channel) => (
                  <label key={channel.key} className="inline-flex items-center gap-2 text-sm text-slate-700">
                    <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.channels.includes(channel.key)} onChange={() => setForm({ ...form, channels: toggle(form.channels, channel.key) })} />
                    {channel.label}
                  </label>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="label">Reminder recipients</p>
                <div className="space-y-2">
                  {roleOptions.map((role) => (
                    <label key={role} className="flex items-center gap-2 text-sm capitalize text-slate-700">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.recipientRoles.includes(role)} onChange={() => setForm({ ...form, recipientRoles: toggle(form.recipientRoles, role) })} />
                      {role}
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs font-medium text-slate-600">Additional people</p>
                <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {people.map((person) => (
                    <label key={person._id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.recipientPersonIds.includes(person._id)} onChange={() => setForm({ ...form, recipientPersonIds: toggle(form.recipientPersonIds, person._id) })} />
                      {person.name}
                    </label>
                  ))}
                  {people.length === 0 && <p className="text-xs text-slate-500">No responsible people yet.</p>}
                </div>
              </div>

              <div>
                <p className="label">Escalation recipients</p>
                <div className="space-y-2">
                  {roleOptions.map((role) => (
                    <label key={role} className="flex items-center gap-2 text-sm capitalize text-slate-700">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.escalationRoles.includes(role)} onChange={() => setForm({ ...form, escalationRoles: toggle(form.escalationRoles, role) })} />
                      {role}
                    </label>
                  ))}
                </div>
                <p className="mt-3 text-xs font-medium text-slate-600">Additional people</p>
                <div className="mt-1 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
                  {people.map((person) => (
                    <label key={person._id} className="flex items-center gap-2 text-sm text-slate-700">
                      <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={form.escalationPersonIds.includes(person._id)} onChange={() => setForm({ ...form, escalationPersonIds: toggle(form.escalationPersonIds, person._id) })} />
                      {person.name}
                    </label>
                  ))}
                  {people.length === 0 && <p className="text-xs text-slate-500">No responsible people yet.</p>}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500">
              In-app reminders need a linked user account. Email and SMS need a recipient address or
              phone number. If no escalation recipients are chosen, reminder recipients are used.
            </p>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setModal(false)}>Cancel</button>
              <button type="submit" className="btn-primary" disabled={busy}>{busy ? "Saving…" : "Save rule"}</button>
            </div>
          </form>
        </Modal>
      )}

      {testOpen && (
        <Modal title="Send a test notification" onClose={() => setTestOpen(false)}>
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Sends an in-app notification to your account. Choose whether to also send email or SMS
              using your contact details.
            </p>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={testEmail} onChange={(e) => setTestEmail(e.target.checked)} />
              Email
            </label>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={testSms} onChange={(e) => setTestSms(e.target.checked)} />
              SMS
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setTestOpen(false)}>Cancel</button>
              <button type="button" className="btn-primary" onClick={sendTest} disabled={busy}>
                {busy ? "Sending…" : "Send test"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
