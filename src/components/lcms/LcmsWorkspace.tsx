"use client";

import { useEffect, useState } from "react";
import LcmsOverview from "@/components/lcms/LcmsOverview";
import LcmsLicences from "@/components/lcms/LcmsLicences";
import LcmsPolicies from "@/components/lcms/LcmsPolicies";
import LcmsDocuments from "@/components/lcms/LcmsDocuments";
import LcmsAiAssistant from "@/components/lcms/LcmsAiAssistant";
import LcmsAssessments from "@/components/lcms/LcmsAssessments";
import LcmsEvidence from "@/components/lcms/LcmsEvidence";
import LcmsRisks from "@/components/lcms/LcmsRisks";
import LcmsRiskConfig from "@/components/lcms/LcmsRiskConfig";
import LcmsCalendar from "@/components/lcms/LcmsCalendar";
import LcmsAudits from "@/components/lcms/LcmsAudits";
import LcmsHistory from "@/components/lcms/LcmsHistory";
import LcmsNotifications from "@/components/lcms/LcmsNotifications";
import LcmsReports from "@/components/lcms/LcmsReports";
import LcmsResponsibilities from "@/components/lcms/LcmsResponsibilities";
import LcmsSettings from "@/components/lcms/LcmsSettings";

const TABS = [
  { key: "overview", label: "Overview", module: "lcms" },
  { key: "ai", label: "AI assistant", module: "lcms" },
  { key: "licences", label: "Licences & permits", module: "lcms-register" },
  { key: "policies", label: "Policies", module: "lcms-policies" },
  { key: "documents", label: "Documents", module: "lcms-documents" },
  { key: "evidence", label: "Evidence", module: "lcms-documents" },
  { key: "risks", label: "Obligations & risk", module: "lcms-risk" },
  { key: "assessments", label: "Self-assessment", module: "lcms-risk" },
  { key: "risk-config", label: "Risk settings", module: "lcms-risk" },
  { key: "calendar", label: "Calendar", module: "lcms-calendar" },
  { key: "audits", label: "Audits & actions", module: "lcms-audits" },
  { key: "history", label: "History", module: "lcms-audits" },
  { key: "reports", label: "Reports", module: "lcms-reports" },
  { key: "notifications", label: "Notifications", module: "lcms-settings" },
  { key: "responsibilities", label: "Responsibilities", module: "lcms-settings" },
  { key: "settings", label: "Settings", module: "lcms-settings" },
] as const;

type TabKey = (typeof TABS)[number]["key"];

export default function LcmsWorkspace({ modules }: { modules: string[] }) {
  const allowed = TABS.filter((tab) => modules.includes(tab.module));
  const [tab, setTab] = useState<TabKey>(allowed[0]?.key ?? "overview");

  useEffect(() => {
    try {
      const requested = new URLSearchParams(window.location.search).get("tab");
      if (requested && allowed.some((t) => t.key === requested)) {
        setTab(requested as TabKey);
      }
    } catch {
      /* ignore */
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function choose(next: TabKey) {
    setTab(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.replaceState(null, "", url.toString());
    } catch {
      /* ignore */
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-indigo-600">
          Legal &amp; Compliance
        </p>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">Compliance workspace</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Track licences, policies, evidence, risks and audits in one place. Access is limited to
          the LCMS modules granted to your role.
        </p>
      </div>

      <nav aria-label="LCMS sections" className="border-b border-slate-200">
        <ul className="-mb-px flex gap-1 overflow-x-auto">
          {allowed.map((t) => {
            const active = t.key === tab;
            return (
              <li key={t.key} className="shrink-0">
                <button
                  type="button"
                  onClick={() => choose(t.key)}
                  aria-current={active ? "page" : undefined}
                  className={
                    active
                      ? "inline-block rounded-t-lg border border-b-0 border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-indigo-700"
                      : "inline-block rounded-t-lg border border-transparent px-4 py-2.5 text-sm font-medium text-slate-500 transition hover:border-slate-200 hover:bg-slate-50 hover:text-slate-700"
                  }
                >
                  {t.label}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {tab === "overview" && <LcmsOverview />}
      {tab === "ai" && <LcmsAiAssistant />}
      {tab === "licences" && <LcmsLicences />}
      {tab === "policies" && <LcmsPolicies />}
      {tab === "documents" && <LcmsDocuments />}
      {tab === "evidence" && <LcmsEvidence />}
      {tab === "risks" && <LcmsRisks />}
      {tab === "assessments" && <LcmsAssessments />}
      {tab === "risk-config" && <LcmsRiskConfig />}
      {tab === "calendar" && <LcmsCalendar />}
      {tab === "audits" && <LcmsAudits />}
      {tab === "history" && <LcmsHistory />}
      {tab === "reports" && <LcmsReports />}
      {tab === "notifications" && <LcmsNotifications />}
      {tab === "responsibilities" && <LcmsResponsibilities />}
      {tab === "settings" && <LcmsSettings />}
    </div>
  );
}
