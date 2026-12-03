import { v } from "convex/values";
import { query } from "./_generated/server";
import { assertSecret, requireMember, tsNow, userNamesForOrg } from "./lib";

const REPORTS = [
  "obligations",
  "licences",
  "policies",
  "actions",
  "evidence",
  "findings",
  "audits",
] as const;
type ReportKey = (typeof REPORTS)[number];

const band = v.union(v.literal("green"), v.literal("amber"), v.literal("red"));

function validDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function dateInRange(date: string | null | undefined, from?: string, to?: string): boolean {
  if (!from && !to) return true;
  if (!date) return false;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function dateOf(ms?: number | null): string {
  return ms ? new Date(ms).toISOString().slice(0, 10) : "";
}

function normalise(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

/**
 * Server-side register export. The API layer derives orgId from the session;
 * filters only identify records within that organisation. Formula injection is
 * neutralised by the CSV/HTML export helpers in the web layer.
 */
export const register = query({
  args: {
    secret: v.string(),
    orgId: v.id("organizations"),
    actorId: v.id("users"),
    report: v.string(),
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    status: v.optional(v.string()),
    band: v.optional(band),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertSecret(args.secret);
    const me = await requireMember(ctx, args.orgId, args.actorId);
    if (!REPORTS.includes(args.report as ReportKey)) throw new Error("Unknown report type");
    if (args.from && !validDate(args.from)) throw new Error("Invalid from date");
    if (args.to && !validDate(args.to)) throw new Error("Invalid to date");
    if (args.from && args.to && args.from > args.to) throw new Error("From date must be before to date");
    if (args.status && args.status.length > 40) throw new Error("Invalid status filter");
    if (args.search && args.search.length > 120) throw new Error("Search is too long");
    if (args.departmentId) {
      const dept = await ctx.db.get(args.departmentId);
      if (!dept || dept.orgId !== args.orgId) throw new Error("Department not found");
    }
    if (args.ownerPersonId) {
      const person = await ctx.db.get(args.ownerPersonId);
      if (!person || person.orgId !== args.orgId) throw new Error("Responsible person not found");
    }
    const limit = Math.min(5000, Math.max(1, Math.round(args.limit ?? 5000)));
    const report = args.report as ReportKey;

    const [peopleRows, deptRows, users] = await Promise.all([
      ctx.db.query("lcmsPeople").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("departments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      userNamesForOrg(ctx, args.orgId),
    ]);
    const people = new Map(peopleRows.map((p) => [p._id as string, p] as const));
    const departments = new Map(deptRows.map((d) => [d._id as string, d.name] as const));
    const personName = (id: any) => (id ? people.get(String(id))?.name ?? "" : "");
    const personDept = (id: any) => (id ? people.get(String(id))?.departmentId : undefined);
    const deptName = (id: any) => (id ? departments.get(String(id)) ?? "" : "");
    const statusMatch = (value: string) => !args.status || value === args.status;
    const canViewDocument = (doc: any, owner?: any) => {
      if (me.role === "admin") return true;
      if (doc.visibility === "org") return true;
      if (doc.visibility === "department") {
        return !!doc.departmentId && doc.departmentId === me.departmentId;
      }
      if (doc.visibility === "restricted") return !!owner && owner.userId === me._id;
      return false;
    };
    const searchMatch = (...values: Array<string | null | undefined>) => {
      if (!args.search?.trim()) return true;
      const needle = normalise(args.search);
      return values.some((value) => normalise(value).includes(needle));
    };

    if (report === "obligations") {
      const rows = await ctx.db
        .query("lcmsComplianceItems")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect();
      const filtered = rows
        .filter((o) => !o.deletedAt)
        .filter((o) => !args.departmentId || o.departmentId === args.departmentId)
        .filter((o) => !args.ownerPersonId || o.ownerPersonId === args.ownerPersonId)
        .filter((o) => !args.band || o.band === args.band)
        .filter((o) => statusMatch(o.status))
        .filter((o) => dateInRange(o.dueDate ?? o.nextReviewDate, args.from, args.to))
        .filter((o) =>
          searchMatch(o.obligationCode, o.requirement, o.legalSource, o.regulator, o.category)
        )
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
        .slice(0, limit);
      return {
        report,
        title: "Legal obligations register",
        columns: [
          "Code",
          "Requirement",
          "Legal source",
          "Jurisdiction",
          "Regulator",
          "Type",
          "Department",
          "Owner",
          "Frequency",
          "Due date",
          "Next review",
          "Status",
          "Risk band",
          "Score",
          "Control",
          "Evidence required",
        ],
        rows: filtered.map((o) => [
          o.obligationCode ?? "",
          o.requirement,
          o.legalSource ?? "",
          o.jurisdiction ?? "",
          o.regulator ?? "",
          o.obligationType ?? "",
          deptName(o.departmentId),
          personName(o.ownerPersonId),
          o.frequency,
          o.dueDate ?? "",
          o.nextReviewDate ?? "",
          o.status,
          o.band ?? "",
          o.score ?? "",
          o.controlDescription ?? "",
          o.evidenceRequired ?? "",
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    if (report === "licences") {
      const rows = await ctx.db
        .query("lcmsLicences")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect();
      const filtered = rows
        .filter((l) => !l.deletedAt)
        .filter((l) => !args.departmentId || l.departmentId === args.departmentId)
        .filter((l) => !args.ownerPersonId || l.ownerPersonId === args.ownerPersonId)
        .filter((l) => !args.band || l.riskBand === args.band)
        .filter((l) => statusMatch(l.status))
        .filter((l) => dateInRange(l.expiryDate, args.from, args.to))
        .filter((l) => searchMatch(l.title, l.authority, l.licenceNumber, l.category))
        .sort((a, b) => (a.expiryDate ?? "9999").localeCompare(b.expiryDate ?? "9999"))
        .slice(0, limit);
      return {
        report,
        title: "Licence and permit register",
        columns: [
          "Title",
          "Authority",
          "Number",
          "Category",
          "Department",
          "Owner",
          "Issue date",
          "Expiry date",
          "Renewal date",
          "Status",
          "Risk band",
          "Risk score",
          "Notes",
        ],
        rows: filtered.map((l) => [
          l.title,
          l.authority ?? "",
          l.licenceNumber ?? "",
          l.category ?? "",
          deptName(l.departmentId),
          personName(l.ownerPersonId),
          l.issueDate ?? "",
          l.expiryDate ?? "",
          l.renewalDate ?? "",
          l.status,
          l.riskBand ?? "",
          l.riskScore ?? "",
          l.notes ?? "",
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    if (report === "policies") {
      const rows = await ctx.db
        .query("lcmsPolicies")
        .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
        .collect();
      const filtered = rows
        .filter((p) => !p.deletedAt)
        .filter((p) => !args.departmentId || p.departmentId === args.departmentId)
        .filter((p) => !args.ownerPersonId || p.ownerPersonId === args.ownerPersonId)
        .filter((p) => statusMatch(p.status))
        .filter((p) => dateInRange(p.nextReviewDate ?? p.reviewDate, args.from, args.to))
        .filter((p) => searchMatch(p.code, p.title, p.category))
        .sort((a, b) => (a.nextReviewDate ?? "9999").localeCompare(b.nextReviewDate ?? "9999"))
        .slice(0, limit);
      return {
        report,
        title: "Policy register",
        columns: [
          "Code",
          "Title",
          "Category",
          "Department",
          "Owner",
          "Approver",
          "Status",
          "Version",
          "Effective date",
          "Next review",
        ],
        rows: filtered.map((p) => [
          p.code ?? "",
          p.title,
          p.category ?? "",
          deptName(p.departmentId),
          personName(p.ownerPersonId),
          personName(p.approverPersonId),
          p.status,
          p.currentVersionNumber ?? "",
          p.effectiveDate ?? "",
          p.nextReviewDate ?? "",
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    if (report === "actions") {
      const [rows, obligations, findings] = await Promise.all([
        ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
        ctx.db
          .query("lcmsComplianceItems")
          .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
          .collect(),
        ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ]);
      const obligationMap = new Map(obligations.map((o) => [o._id as string, o] as const));
      const findingMap = new Map(findings.map((f) => [f._id as string, f] as const));
      const filtered = rows
        .filter((a) => {
          const obligation = a.obligationId ? obligationMap.get(String(a.obligationId)) : undefined;
          const departmentId = obligation?.departmentId ?? personDept(a.ownerPersonId);
          return !args.departmentId || departmentId === args.departmentId;
        })
        .filter((a) => !args.ownerPersonId || a.ownerPersonId === args.ownerPersonId)
        .filter((a) => statusMatch(a.status))
        .filter((a) => dateInRange(a.dueDate, args.from, args.to))
        .filter((a) => searchMatch(a.title, a.description, a.actionType, a.source))
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
        .slice(0, limit);
      return {
        report,
        title: "Compliance action tracker",
        columns: [
          "Title",
          "Linked obligation",
          "Linked finding",
          "Priority",
          "Action type",
          "Source",
          "Owner",
          "Due date",
          "Status",
          "Evidence required",
          "Verified at",
        ],
        rows: filtered.map((a) => [
          a.title,
          a.obligationId ? obligationMap.get(String(a.obligationId))?.requirement ?? "" : "",
          a.findingId ? findingMap.get(String(a.findingId))?.finding ?? "" : "",
          a.priority ?? "normal",
          a.actionType ?? "",
          a.source ?? "",
          personName(a.ownerPersonId),
          a.dueDate ?? "",
          a.status,
          a.evidenceRequired ? "Yes" : "No",
          a.verifiedAt ? dateOf(a.verifiedAt) : "",
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    if (report === "evidence") {
      const [rows, documents, obligations, actions, findings, audits, licences, policies] =
        await Promise.all([
          ctx.db.query("lcmsEvidenceLinks").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db.query("lcmsDocuments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db
            .query("lcmsComplianceItems")
            .withIndex("by_org", (q) => q.eq("orgId", args.orgId))
            .collect(),
          ctx.db.query("lcmsActions").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db.query("lcmsLicences").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
          ctx.db.query("lcmsPolicies").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
        ]);
      const documentMap = new Map(documents.map((d) => [d._id as string, d] as const));
      const entityMaps: Record<string, Map<string, string>> = {
        obligation: new Map(obligations.map((o) => [o._id as string, o.requirement] as const)),
        action: new Map(actions.map((a) => [a._id as string, a.title] as const)),
        finding: new Map(findings.map((f) => [f._id as string, f.finding] as const)),
        audit: new Map(audits.map((a) => [a._id as string, a.title] as const)),
        licence: new Map(licences.map((l) => [l._id as string, l.title] as const)),
        policy: new Map(policies.map((p) => [p._id as string, p.title] as const)),
      };
      const filtered = rows
        .filter((e) => {
          const doc = documentMap.get(String(e.documentId));
          if (!doc || doc.deletedAt) return false;
          const owner = doc.ownerPersonId ? people.get(String(doc.ownerPersonId)) : undefined;
          return canViewDocument(doc, owner);
        })
        .filter((e) => {
          const doc = documentMap.get(String(e.documentId));
          const departmentId = doc?.departmentId ?? personDept(doc?.ownerPersonId);
          return !args.departmentId || departmentId === args.departmentId;
        })
        .filter((e) => {
          const doc = documentMap.get(String(e.documentId));
          return !args.ownerPersonId || doc?.ownerPersonId === args.ownerPersonId;
        })
        .filter((e) => statusMatch(e.status))
        .filter((e) => dateInRange(dateOf(e.createdAt), args.from, args.to))
        .filter((e) => {
          const doc = documentMap.get(String(e.documentId));
          return searchMatch(doc?.title, e.evidenceType, e.notes);
        })
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, limit);
      return {
        report,
        title: "Compliance evidence register",
        columns: [
          "Document",
          "Entity type",
          "Entity",
          "Evidence type",
          "Status",
          "Reviewed by",
          "Reviewed at",
          "Notes",
          "Linked at",
        ],
        rows: filtered.map((e) => [
          documentMap.get(String(e.documentId))?.title ?? "",
          e.entityType,
          entityMaps[e.entityType]?.get(String(e.entityId)) ?? e.entityId,
          e.evidenceType ?? "",
          e.status,
          e.reviewedBy ? users.get(String(e.reviewedBy)) ?? "" : "",
          e.reviewedAt ? dateOf(e.reviewedAt) : "",
          e.notes ?? "",
          dateOf(e.createdAt),
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    if (report === "findings") {
      const [rows, audits, documents] = await Promise.all([
        ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
        ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
        ctx.db.query("lcmsDocuments").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ]);
      const auditMap = new Map(audits.map((a) => [a._id as string, a] as const));
      const documentMap = new Map(documents.map((d) => [d._id as string, d] as const));
      const filtered = rows
        .filter((f) => !args.departmentId || personDept(f.ownerPersonId) === args.departmentId)
        .filter((f) => !args.ownerPersonId || f.ownerPersonId === args.ownerPersonId)
        .filter((f) => statusMatch(f.status))
        .filter((f) => dateInRange(f.dueDate, args.from, args.to))
        .filter((f) => searchMatch(f.finding, f.severity))
        .sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"))
        .slice(0, limit);
      return {
        report,
        title: "Audit findings register",
        columns: [
          "Finding",
          "Audit",
          "Severity",
          "Owner",
          "Due date",
          "Status",
          "Evidence document",
          "Closed at",
        ],
        rows: filtered.map((f) => [
          f.finding,
          auditMap.get(String(f.auditId))?.title ?? "",
          f.severity,
          personName(f.ownerPersonId),
          f.dueDate ?? "",
          f.status,
          f.evidenceDocumentId
            ? (() => {
                const doc = documentMap.get(String(f.evidenceDocumentId));
                if (!doc) return "";
                const owner = doc.ownerPersonId ? people.get(String(doc.ownerPersonId)) : undefined;
                return canViewDocument(doc, owner) ? doc.title : "[restricted]";
              })()
            : "",
          f.closedAt ? dateOf(f.closedAt) : "",
        ]),
        total: filtered.length,
        generatedAt: tsNow(),
      };
    }

    const [rows, findings] = await Promise.all([
      ctx.db.query("lcmsAudits").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
      ctx.db.query("lcmsFindings").withIndex("by_org", (q) => q.eq("orgId", args.orgId)).collect(),
    ]);
    const findingCounts = new Map<string, { total: number; open: number }>();
    for (const finding of findings) {
      const key = String(finding.auditId);
      const counts = findingCounts.get(key) ?? { total: 0, open: 0 };
      counts.total += 1;
      if (finding.status !== "closed") counts.open += 1;
      findingCounts.set(key, counts);
    }
    const filtered = rows
      .filter((a) => !a.deletedAt)
      .filter((a) => !args.departmentId || personDept(a.auditorPersonId) === args.departmentId)
      .filter((a) => !args.ownerPersonId || a.auditorPersonId === args.ownerPersonId)
      .filter((a) => statusMatch(a.status))
      .filter((a) => dateInRange(a.startDate, args.from, args.to))
      .filter((a) => searchMatch(a.title, a.scope, a.auditorName, a.auditType))
      .sort((a, b) => b.startDate.localeCompare(a.startDate))
      .slice(0, limit);
    return {
      report,
      title: "Compliance audit register",
      columns: [
        "Title",
        "Type",
        "Scope",
        "Auditor",
        "Start date",
        "End date",
        "Status",
        "Rating",
        "Findings",
        "Open findings",
      ],
      rows: filtered.map((a) => {
        const counts = findingCounts.get(String(a._id)) ?? { total: 0, open: 0 };
        return [
          a.title,
          a.auditType,
          a.scope ?? "",
          a.auditorName ?? personName(a.auditorPersonId),
          a.startDate,
          a.endDate ?? "",
          a.status,
          a.overallRating ?? "",
          counts.total,
          counts.open,
        ];
      }),
      total: filtered.length,
      generatedAt: tsNow(),
    };
  },
});
