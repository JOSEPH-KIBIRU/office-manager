import Link from "next/link";

const FEATURES = [
  "Legal obligations register with legal source, regulator, jurisdiction, owner and review dates",
  "Licences, policies and evidence with version history and approval controls",
  "Configurable risk matrix, self-assessments and corrective action tracking",
  "Audits, findings and compliance reports for management or regulators",
  "Email, SMS and in-app reminders with escalation for overdue items",
  "AI-assisted policy import and obligation extraction — reviewed before saving",
];

const SIGNALS = [
  { label: "Obligations", value: "24", note: "2 overdue", tone: "from-indigo-500/25 to-indigo-500/5 text-indigo-200" },
  { label: "Red risks", value: "3", note: "Needs attention", tone: "from-rose-500/25 to-rose-500/5 text-rose-200" },
  { label: "Evidence to review", value: "5", note: "Pending", tone: "from-amber-500/25 to-amber-500/5 text-amber-200" },
  { label: "Policies due", value: "2", note: "This quarter", tone: "from-cyan-500/25 to-cyan-500/5 text-cyan-200" },
];

export default function LegalCompliance() {
  return (
    <section id="lcms" className="section scroll-mt-36 border-t border-white/5">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <p className="eyebrow">Legal &amp; compliance add-on</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-[-0.02em] text-white sm:text-4xl">
              Legal compliance that lives with the rest of your office.
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-zinc-400">
              Office Manager&apos;s optional Legal Compliance Management System (LCMS) gives Kenyan
              businesses one workspace for legal obligations, licences, policies, evidence, risk,
              audits and corrective actions. No more scattered registers, missed renewals or policy
              files that nobody can find.
            </p>

            <ul className="mt-6 grid gap-x-6 gap-y-3 sm:grid-cols-2">
              {FEATURES.map((feature) => (
                <li key={feature} className="flex items-start gap-2.5 text-sm leading-6 text-zinc-300">
                  <span className="mt-1 grid h-4 w-4 flex-none place-items-center rounded-full bg-emerald-500/15 text-emerald-400">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} className="h-3 w-3" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" d="m5 13 4 4L19 7" />
                    </svg>
                  </span>
                  {feature}
                </li>
              ))}
            </ul>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/solutions/legal-compliance"
                className="inline-flex items-center justify-center rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-900/30 transition hover:bg-indigo-500"
              >
                Explore legal compliance
              </Link>
              <a
                href="#contact"
                className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-6 py-3 text-sm font-semibold text-white backdrop-blur transition hover:bg-white/10"
              >
                Request a demo
              </a>
            </div>

            <p className="mt-4 text-xs leading-relaxed text-zinc-500">
              LCMS is an opt-in add-on, separately subscribed from core Office Manager modules. AI
              suggestions are never applied without human review.
            </p>
          </div>

          <div className="relative">
            <div className="pointer-events-none absolute -inset-6 rounded-[3rem] bg-[radial-gradient(circle_at_70%_20%,rgba(99,102,241,0.22),transparent_62%)] blur-2xl" />
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0b0b12] shadow-2xl shadow-black/30">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-indigo-300">
                    LCMS
                  </p>
                  <p className="mt-1 text-sm font-semibold text-white">Compliance command centre</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  Live
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 p-5">
                {SIGNALS.map((signal) => (
                  <div
                    key={signal.label}
                    className={`rounded-2xl border border-white/10 bg-gradient-to-br p-4 ${signal.tone}`}
                  >
                    <p className="text-[11px] font-medium text-zinc-400">{signal.label}</p>
                    <p className="mt-1 text-2xl font-semibold text-white">{signal.value}</p>
                    <p className="mt-1 text-[11px] opacity-80">{signal.note}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-2 px-5 pb-5">
                {[
                  ["Annual returns filing", "Overdue by 3 days", "bg-rose-500/15 text-rose-300"],
                  ["Health & safety policy review", "Due in 4 days", "bg-amber-500/15 text-amber-300"],
                  ["Data protection evidence", "Accepted", "bg-emerald-500/15 text-emerald-300"],
                ].map(([title, status, tone]) => (
                  <div
                    key={title}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/[0.06] bg-white/[0.025] px-3.5 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-zinc-200">{title}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-500">{status}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-semibold ${tone}`}>
                      {status.split(" ")[0]}
                    </span>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 px-5 py-3 text-[11px] text-zinc-500">
                <span>Obligations · Policies · Evidence · Audits</span>
                <span className="inline-flex items-center gap-1.5 text-indigo-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
                  AI policy import ready
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
