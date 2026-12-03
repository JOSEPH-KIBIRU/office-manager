import { v } from "convex/values";
import { query } from "./_generated/server";
import { assertSecret, requireMember, tsNow } from "./lib";

const band = v.union(v.literal("green"), v.literal("amber"), v.literal("red"));

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function dateDiff(from: string, to: string): number {
  return Math.round(
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * 60 * 60 * 1000)
  );
}

function monthKey(timestamp: number): string {
  const d = new Date(timestamp);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(timestamp: number): string {
  const d = new Date(timestamp);
  return `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
}

function dateInRange(date: string | null | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function todayIso(): string {
  return isoDate(new Date());
}

/**
 * Aggregated, filtered command-centre data for the LCMS dashboard.
 *
 * All data is fetched by orgId; the client can never pass an org. Filters are
 * validated against the org's own departments and people. The query favours a
 * clear, correct aggregate for current LCMS volumes over premature snapshotting.
 */
export const commandCentre = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    band: v.optional(band),
    obligationStatus: v.optional(v.string()),
    trendMonths: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);

    if (args.from && !validDate(args.from)) throw new Error("Invalid from date");
    if (args.to && !validDate(args.to)) throw new Error("Invalid to date");
    if (args.from && args.to && args.from > args.to) throw new Error("From date must be before to date");
    const trendMonths = Math.min(12, Math.max(3, Math.round(args.trendMonths ?? 6)));
    if (args.obligationStatus && args.obligationStatus.length > 40) {
      throw new Error("Invalid obligation status");
    }
    if (args.departmentId) {
      const dept = await ctx.db.get(args.departmentId);
      if (!dept || dept.orgId !== args.orgId) throw new Error("Department not found");
    }
    if (args.ownerPersonId) {
      const person = await ctx.db.get(args.ownerPersonId);
      if (!person || person.orgId !== args.orgId) throw new Error("Responsible person not found");
    }

    const today = todayIso();
    const soon = isoDate(addDays(new Date(`${today}T00:00:00Z`), 30));
    const upcomingLimit = isoDate(addDays(new Date(`${today}T00:00:00Z`), 60));

    const [
      licences,
      policies,
      obligations,
      audits,
      findings,
      actions,
      evidence,
      documents,
      logs,
      peopleRows,
      deptRows,
    ] = await Promise.all([
      ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db
        .query("lcmsComplianceItems")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect(),
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsEvidenceLinks").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsDocuments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("auditLogs").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("departments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);

    const people = new Map(peopleRows.map((p) => [p._id as string, p] as const));
    const departments = new Map(deptRows.map((d) => [d._id as string, d.name] as const));
    const obligationMap = new Map(obligations.map((o) => [o._id as string, o] as const));
    const documentMap = new Map(documents.map((d) => [d._id as string, d] as const));
    const personName = (id: any) => (id ? people.get(String(id))?.name ?? null : null);
    const canViewDocument = (doc: any, owner?: any) => {
      if (me.role === "admin") return true;
      if (doc.visibility === "org") return true;
      if (doc.visibility === "department") {
        return !!doc.departmentId && doc.departmentId === me.departmentId;
      }
      if (doc.visibility === "restricted") return !!owner && owner.userId === me._id;
      return false;
    };

    const byDept = (record: any) => !args.departmentId || record.departmentId === args.departmentId;
    const byOwner = (record: any) => !args.ownerPersonId || record.ownerPersonId === args.ownerPersonId;
    const live = (record: any) => !record.deletedAt;

    const actionDept = (action: any) =>
      action.obligationId ? obligationMap.get(String(action.obligationId))?.departmentId : undefined;

    const obligationMatches = (o: any, includeDate = true) => {
      if (!live(o)) return false;
      if (!byDept(o) || !byOwner(o)) return false;
      if (args.band && o.band !== args.band) return false;
      if (args.obligationStatus && o.status !== args.obligationStatus) return false;
      if (includeDate && (args.from || args.to)) {
        return dateInRange(o.dueDate, args.from, args.to) || dateInRange(o.nextReviewDate, args.from, args.to);
      }
      return true;
    };

    const filteredObligations = obligations.filter((o) => obligationMatches(o));
    const trendObligations = obligations.filter((o) => obligationMatches(o, false));

    const filteredLicences = licences.filter(
      (l) =>
        live(l) &&
        byDept(l) &&
        byOwner(l) &&
        (args.band ? l.riskBand === args.band : true) &&
        dateInRange(l.expiryDate, args.from, args.to)
    );
    const filteredPolicies = policies.filter(
      (p) =>
        live(p) &&
        byDept(p) &&
        byOwner(p) &&
        dateInRange(p.nextReviewDate ?? p.reviewDate, args.from, args.to)
    );
    const filteredAudits = audits.filter(
      (a) =>
        live(a) &&
        byOwner({ ownerPersonId: a.auditorPersonId }) &&
        dateInRange(a.startDate, args.from, args.to)
    );
    const filteredFindings = findings.filter(
      (f) => byOwner(f) && dateInRange(f.dueDate, args.from, args.to)
    );
    const filteredActions = actions.filter(
      (a) =>
        byOwner(a) &&
        (!args.departmentId || actionDept(a) === args.departmentId) &&
        dateInRange(a.dueDate, args.from, args.to)
    );
    const visibleEvidence = evidence.filter((e) => {
      const doc = documentMap.get(String(e.documentId));
      if (!doc || doc.deletedAt) return false;
      const owner = doc.ownerPersonId ? people.get(String(doc.ownerPersonId)) : undefined;
      if (!canViewDocument(doc, owner)) return false;
      if (args.departmentId && (doc.departmentId ?? owner?.departmentId) !== args.departmentId) {
        return false;
      }
      if (args.ownerPersonId && doc.ownerPersonId !== args.ownerPersonId) return false;
      return true;
    });
    const filteredEvidence = visibleEvidence.filter((e) =>
      dateInRange(isoDate(new Date(e.createdAt)), args.from, args.to)
    );

    const openActions = filteredActions.filter(
      (a) => a.status !== "completed" && a.status !== "verified"
    );
    const openFindings = filteredFindings.filter((f) => f.status !== "closed");

    // Trend should reflect the substantive filters but not the deadline window,
    // otherwise a narrow date filter produces a misleading month-over-month view.
    const trendActions = actions.filter(
      (a) => byOwner(a) && (!args.departmentId || actionDept(a) === args.departmentId)
    );
    const trendEvidence = visibleEvidence;
    const buckets = new Map<
      string,
      { month: string; label: string; obligations: number; actionsClosed: number; evidence: number }
    >();
    const now = new Date();
    for (let i = trendMonths - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      const key = monthKey(d.getTime());
      buckets.set(key, {
        month: key,
        label: monthLabel(d.getTime()),
        obligations: 0,
        actionsClosed: 0,
        evidence: 0,
      });
    }
    for (const o of trendObligations) {
      const bucket = buckets.get(monthKey(o.createdAt));
      if (bucket) bucket.obligations += 1;
    }
    for (const a of trendActions) {
      const closedAt = a.completedAt ?? a.verifiedAt;
      if (!closedAt) continue;
      const bucket = buckets.get(monthKey(closedAt));
      if (bucket) bucket.actionsClosed += 1;
    }
    for (const e of trendEvidence) {
      const bucket = buckets.get(monthKey(e.createdAt));
      if (bucket) bucket.evidence += 1;
    }

    const risk = {
      green: filteredObligations.filter((o) => o.band === "green").length,
      amber: filteredObligations.filter((o) => o.band === "amber").length,
      red: filteredObligations.filter((o) => o.band === "red").length,
      unrated: filteredObligations.filter((o) => !o.band).length,
    };

    const departmentCounts = new Map<
      string,
      { id: string | null; name: string; total: number; red: number; overdue: number }
    >();
    for (const o of filteredObligations) {
      const key = o.departmentId ? String(o.departmentId) : "unassigned";
      const row =
        departmentCounts.get(key) ??
        {
          id: o.departmentId ? String(o.departmentId) : null,
          name: o.departmentId ? departments.get(String(o.departmentId)) ?? "Department" : "Unassigned",
          total: 0,
          red: 0,
          overdue: 0,
        };
      row.total += 1;
      if (o.band === "red") row.red += 1;
      if (o.dueDate && o.dueDate < today && o.status !== "compliant") row.overdue += 1;
      departmentCounts.set(key, row);
    }

    const statusCounts = new Map<string, number>();
    for (const o of filteredObligations) {
      statusCounts.set(o.status, (statusCounts.get(o.status) ?? 0) + 1);
    }

    const workload = new Map<
      string,
      { id: string | null; name: string; open: number; overdue: number; obligations: number }
    >();
    for (const a of openActions) {
      const key = a.ownerPersonId ? String(a.ownerPersonId) : "unassigned";
      const row =
        workload.get(key) ??
        {
          id: a.ownerPersonId ? String(a.ownerPersonId) : null,
          name: personName(a.ownerPersonId) ?? "Unassigned",
          open: 0,
          overdue: 0,
          obligations: 0,
        };
      row.open += 1;
      if (a.dueDate && a.dueDate < today) row.overdue += 1;
      workload.set(key, row);
    }
    for (const o of filteredObligations) {
      if (!o.ownerPersonId) continue;
      const key = String(o.ownerPersonId);
      const row =
        workload.get(key) ??
        {
          id: key,
          name: personName(o.ownerPersonId) ?? "Responsible person",
          open: 0,
          overdue: 0,
          obligations: 0,
        };
      row.obligations += 1;
      workload.set(key, row);
    }

    const upcomingCandidates: Array<{
      id: string;
      type: string;
      title: string;
      dueDate: string;
      daysLeft: number;
      ownerName: string | null;
      status: string;
      tab: string;
    }> = [];
    const pushUpcoming = (
      id: string,
      type: string,
      title: string,
      date: string | null | undefined,
      ownerName: string | null,
      status: string,
      tab: string
    ) => {
      if (!date || date < today || date > upcomingLimit) return;
      if (args.from && date < args.from) return;
      if (args.to && date > args.to) return;
      upcomingCandidates.push({
        id,
        type,
        title,
        dueDate: date,
        daysLeft: dateDiff(today, date),
        ownerName,
        status,
        tab,
      });
    };
    for (const o of filteredObligations) {
      const date = [o.dueDate, o.nextReviewDate].filter(Boolean).sort()[0] as string | undefined;
      pushUpcoming(o._id, "Obligation", o.requirement, date, personName(o.ownerPersonId), o.status, "risks");
    }
    for (const l of filteredLicences) {
      pushUpcoming(l._id, "Licence", l.title, l.expiryDate, personName(l.ownerPersonId), l.status, "licences");
    }
    for (const p of filteredPolicies) {
      pushUpcoming(
        p._id,
        "Policy review",
        p.title,
        p.nextReviewDate ?? p.reviewDate,
        personName(p.ownerPersonId),
        p.status,
        "policies"
      );
    }
    for (const a of openActions) {
      pushUpcoming(a._id, "Action", a.title, a.dueDate, personName(a.ownerPersonId), a.status, "audits");
    }
    for (const f of openFindings) {
      pushUpcoming(f._id, "Finding", f.finding, f.dueDate, personName(f.ownerPersonId), f.status, "audits");
    }
    upcomingCandidates.sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));

    const attention: Array<{
      id: string;
      type: string;
      title: string;
      reason: string;
      dueDate: string | null;
      tab: string;
      tone: "red" | "amber";
    }> = [];
    const addAttention = (
      id: string,
      type: string,
      title: string,
      reason: string,
      dueDate: string | null | undefined,
      tab: string,
      tone: "red" | "amber"
    ) => {
      if (attention.some((item) => item.type === type && item.id === id)) return;
      attention.push({ id, type, title, reason, dueDate: dueDate ?? null, tab, tone });
    };
    for (const l of filteredLicences) {
      if (l.expiryDate && l.expiryDate < today) {
        addAttention(l._id, "Licence", l.title, "Licence expired", l.expiryDate, "licences", "red");
      } else if (l.expiryDate && l.expiryDate <= soon) {
        addAttention(
          l._id,
          "Licence",
          l.title,
          `Expires in ${dateDiff(today, l.expiryDate)} day(s)`,
          l.expiryDate,
          "licences",
          "amber"
        );
      }
    }
    for (const p of filteredPolicies) {
      const review = p.nextReviewDate ?? p.reviewDate;
      if (review && review <= soon) {
        addAttention(
          p._id,
          "Policy",
          p.title,
          review < today ? "Review overdue" : "Review due soon",
          review,
          "policies",
          review < today ? "red" : "amber"
        );
      }
    }
    for (const o of filteredObligations) {
      if (o.status === "non_compliant") {
        addAttention(o._id, "Obligation", o.requirement, "Marked non-compliant", o.dueDate, "risks", "red");
      } else if (o.dueDate && o.dueDate < today && o.status !== "compliant") {
        addAttention(o._id, "Obligation", o.requirement, "Obligation overdue", o.dueDate, "risks", "red");
      } else if (o.band === "red") {
        addAttention(o._id, "Obligation", o.requirement, "Red risk", o.dueDate, "risks", "amber");
      }
    }
    for (const a of openActions) {
      if (a.dueDate && a.dueDate < today) {
        addAttention(a._id, "Action", a.title, "Action overdue", a.dueDate, "audits", "red");
      }
    }
    for (const f of openFindings) {
      if (f.dueDate && f.dueDate < today) {
        addAttention(f._id, "Finding", f.finding, "Finding overdue", f.dueDate, "audits", "red");
      }
    }
    for (const e of filteredEvidence) {
      if (e.status === "pending" && e.createdAt < Date.now() - 14 * 24 * 60 * 60 * 1000) {
        addAttention(e.entityId, "Evidence", "Evidence awaiting review", "Pending for over 14 days", null, "evidence", "amber");
      }
    }
    attention.sort((a, b) => {
      if (a.tone !== b.tone) return a.tone === "red" ? -1 : 1;
      return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999");
    });

    return {
      generatedAt: tsNow(),
      today,
      filters: {
        from: args.from ?? null,
        to: args.to ?? null,
        departmentId: args.departmentId ?? null,
        ownerPersonId: args.ownerPersonId ?? null,
        band: args.band ?? null,
        obligationStatus: args.obligationStatus ?? null,
        trendMonths,
      },
      departments: deptRows
        .map((d) => ({ id: d._id as string, name: d.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      people: peopleRows
        .filter((p) => p.active)
        .map((p) => ({ id: p._id as string, name: p.name }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      kpis: {
        obligations: {
          total: filteredObligations.length,
          compliant: filteredObligations.filter((o) => o.status === "compliant").length,
          atRisk: filteredObligations.filter((o) => o.status === "at_risk").length,
          nonCompliant: filteredObligations.filter((o) => o.status === "non_compliant").length,
          notAssessed: filteredObligations.filter((o) => o.status === "not_assessed").length,
          overdue: filteredObligations.filter(
            (o) => o.dueDate && o.dueDate < today && o.status !== "compliant"
          ).length,
          dueSoon: filteredObligations.filter(
            (o) => o.dueDate && o.dueDate >= today && o.dueDate <= soon && o.status !== "compliant"
          ).length,
        },
        licences: {
          total: filteredLicences.length,
          expired: filteredLicences.filter(
            (l) => l.status === "expired" || (l.expiryDate && l.expiryDate < today)
          ).length,
          expiring: filteredLicences.filter(
            (l) => l.expiryDate && l.expiryDate >= today && l.expiryDate <= soon
          ).length,
          active: filteredLicences.filter((l) => l.status === "active").length,
        },
        policies: {
          total: filteredPolicies.length,
          dueReview: filteredPolicies.filter(
            (p) => (p.nextReviewDate ?? p.reviewDate) && (p.nextReviewDate ?? p.reviewDate)! <= soon
          ).length,
          draft: filteredPolicies.filter((p) => p.status === "draft" || p.status === "in_review").length,
          published: filteredPolicies.filter((p) => p.status === "published").length,
        },
        audits: {
          total: filteredAudits.length,
          open: filteredAudits.filter((a) => a.status !== "closed").length,
        },
        findings: {
          total: filteredFindings.length,
          open: openFindings.length,
          overdue: openFindings.filter((f) => f.dueDate && f.dueDate < today).length,
        },
        actions: {
          total: filteredActions.length,
          open: openActions.length,
          overdue: openActions.filter((a) => a.dueDate && a.dueDate < today).length,
          completed: filteredActions.filter(
            (a) => a.status === "completed" || a.status === "verified"
          ).length,
        },
        evidence: {
          total: filteredEvidence.length,
          pending: filteredEvidence.filter((e) => e.status === "pending").length,
          accepted: filteredEvidence.filter((e) => e.status === "accepted").length,
          rejected: filteredEvidence.filter((e) => e.status === "rejected").length,
        },
      },
      risk,
      obligationsByDepartment: Array.from(departmentCounts.values()).sort(
        (a, b) => b.total - a.total || a.name.localeCompare(b.name)
      ),
      obligationsByStatus: Array.from(statusCounts.entries())
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
      workload: Array.from(workload.values())
        .sort((a, b) => b.open - a.open || b.obligations - a.obligations || a.name.localeCompare(b.name))
        .slice(0, 8),
      trend: Array.from(buckets.values()),
      upcoming: upcomingCandidates.slice(0, 10),
      attention: attention.slice(0, 10),
      activity: logs
        .filter((l) => l.module === "lcms")
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 8)
        .map((l) => ({
          id: l._id,
          actor: l.actorName,
          summary: l.summary,
          createdAt: l.createdAt,
        })),
    };
  },
});
