import { getLcmsAccess } from "@/lib/lcmsAccess";

export default async function LcmsLayout({ children }: { children: React.ReactNode }) {
  const access = await getLcmsAccess();
  if (!access) {
    return (
      <div className="mx-auto max-w-xl py-10">
        <div className="card p-8 text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
            Legal &amp; Compliance
          </p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">LCMS is not active</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            This workspace requires an active LCMS subscription. Contact your provider to enable it
            for your company, or ask your director to grant you the relevant LCMS permissions.
          </p>
          <a href="mailto:support@pigiecore.co.ke" className="btn-primary mt-6 inline-block">
            Contact support
          </a>
        </div>
      </div>
    );
  }
  return <>{children}</>;
}
