import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema(
  {
  organizations: defineTable({
    name: v.string(),
    slug: v.string(),
    active: v.boolean(),
    createdAt: v.number(),
    logoFileId: v.optional(v.union(v.id("_storage"), v.null())),
    logoUrl: v.optional(v.union(v.string(), v.null())),
    logoKey: v.optional(v.union(v.string(), v.null())),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    taxNumber: v.optional(v.string()),
    website: v.optional(v.string()),
    // Working week: 0 = Sunday … 6 = Saturday. Used to compute actual leave
    // days (weekends and public holidays excluded). Defaults to Mon–Fri.
    workingDays: v.optional(v.array(v.number())),
    // KRA eTIMS (electronic tax invoice) settings.
    etimsEnabled: v.optional(v.boolean()),
    etimsEnv: v.optional(v.union(v.literal("sandbox"), v.literal("production"))),
    etimsBaseUrl: v.optional(v.string()),
    etimsTin: v.optional(v.string()),
    etimsBhfId: v.optional(v.string()),
    etimsDeviceSerial: v.optional(v.string()),
    etimsApiKey: v.optional(v.string()),
    etimsApiSecret: v.optional(v.string()),
    // Invoice payment reminders (dunning).
    remindersEnabled: v.optional(v.boolean()),
    reminderIntervalDays: v.optional(v.number()),
    reminderMax: v.optional(v.number()),
    // Leave policy.
    leaveEntitlement: v.optional(v.number()),
    leaveCarryOverMax: v.optional(v.number()),
    leaveEncashment: v.optional(v.boolean()),
    // Attendance / time clock.
    workStartTime: v.optional(v.string()),
    workEndTime: v.optional(v.string()),
    graceMinutes: v.optional(v.number()),
    // Fine-grained per-role module access. Keys are roles ("secretary",
    // "manager", "employee"); values are the granted module keys. "admin" is
    // always full access and is never stored here. A role with no entry keeps
    // its defaults.
    rolePermissions: v.optional(v.record(v.string(), v.array(v.string()))),
    // Company-defined extra roles beyond the built-in admin/secretary/manager/
    // employee set. Each is { key, label }; their module grants live in
    // rolePermissions keyed by `key`.
    customRoles: v.optional(v.array(v.object({ key: v.string(), label: v.string() }))),
    // Platform feature cap set by the super admin. When present, only these
    // modules are available to the company at all — they cannot be granted in
    // the company's Roles & permissions tab and are hidden from every role.
    // Absent/undefined means "all modules enabled" (the default).
    enabledModules: v.optional(v.array(v.string())),
    // Invoice defaults (entered once per company; applied to every invoice
    // unless a specific invoice overrides them).
    paymentDetails: v.optional(v.string()),
    invoiceNotes: v.optional(v.string()),
    invoiceTerms: v.optional(v.string()),
    // Soft delete: when set, the company is archived (hidden + login blocked) but
    // all of its data is retained and it can be restored.
    deletedAt: v.optional(v.number()),
    deletedBy: v.optional(v.id("users")),
    lastAccessedAt: v.optional(v.number()),
  }).index("by_slug", ["slug"]),

  users: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    email: v.string(),
    phone: v.optional(v.string()),
    passwordHash: v.string(),
    // Built-in roles: "admin" (Director), "secretary" (Admin / Secretary),
    // "manager", "employee", "super_admin". Companies may also define their own
    // roles (see organizations.customRoles), so this is a free-form string that
    // is validated against the company's role list at the API layer.
    role: v.string(),
    platformRole: v.optional(
      v.union(v.literal("superadmin"), v.literal("platform_owner"))
    ),
    employeeNumber: v.optional(v.string()),
    basicSalary: v.optional(v.number()),
    statutoryNumber: v.optional(v.string()),
    bankName: v.optional(v.string()),
    bankAccount: v.optional(v.string()),
    mpesaNumber: v.optional(v.string()),
    employmentType: v.optional(
      v.union(v.literal("permanent"), v.literal("permanent_pensionable"))
    ),
    helbDeduction: v.optional(v.number()),
    departmentId: v.optional(v.id("departments")),
    termsAgreedAt: v.optional(v.number()),
    termsVersion: v.optional(v.string()),
    leaveBalance: v.number(),
    mustChangePassword: v.boolean(),
    active: v.boolean(),
    lastLoginAt: v.optional(v.number()),
    twoFactorSecret: v.optional(v.string()),
    twoFactorEnabledAt: v.optional(v.number()),
    twoFactorRecoveryHashes: v.optional(v.array(v.string())),
    sessionVersion: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_email", ["email"])
    .index("by_org", ["orgId"])
    .index("by_org_department", ["orgId", "departmentId"]),

  departments: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  leaves: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    startDate: v.string(),
    endDate: v.string(),
    days: v.number(),
    leaveType: v.string(),
    reason: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.string()),
    adminNote: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"]),

  leaveCarryOvers: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    year: v.number(),
    carriedDays: v.number(),
    encashedDays: v.number(),
    paidAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_user", ["orgId", "userId"]),

  attendance: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    date: v.string(),
    clockInAt: v.number(),
    clockOutAt: v.optional(v.number()),
    note: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_user", ["orgId", "userId"])
    .index("by_org_date", ["orgId", "date"]),

  documents: defineTable({
    orgId: v.id("organizations"),
    userId: v.optional(v.id("users")),
    title: v.string(),
    category: v.union(
      v.literal("contract"),
      v.literal("license"),
      v.literal("insurance"),
      v.literal("certificate"),
      v.literal("other")
    ),
    issuedDate: v.optional(v.string()),
    expiryDate: v.optional(v.string()),
    fileName: v.optional(v.string()),
    fileId: v.optional(v.id("_storage")),
    fileUrl: v.optional(v.string()),
    fileKey: v.optional(v.string()),
    notes: v.optional(v.string()),
    remLastAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_expiry", ["orgId", "expiryDate"]),

  // ---------------------------------------------------------------------------
  // LCMS (Legal Compliance Management System) — opt-in, org-scoped add-on.
  // Kept separate from the generic documents table so legal records can have
  // immutable versions, approvals, evidence files and a tenant-scoped audit trail.
  // ---------------------------------------------------------------------------

  lcmsLicences: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    authority: v.optional(v.string()),
    licenceNumber: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    issueDate: v.optional(v.string()),
    expiryDate: v.optional(v.string()),
    renewalDate: v.optional(v.string()),
    status: v.union(
      v.literal("active"),
      v.literal("expiring"),
      v.literal("expired"),
      v.literal("suspended"),
      v.literal("revoked")
    ),
    riskLikelihood: v.optional(v.number()),
    riskImpact: v.optional(v.number()),
    riskScore: v.optional(v.number()),
    riskBand: v.optional(v.union(v.literal("green"), v.literal("amber"), v.literal("red"))),
    reminderDays: v.optional(v.number()),
    documentId: v.optional(v.id("lcmsDocuments")),
    notes: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_expiry", ["orgId", "expiryDate"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_owner", ["orgId", "ownerPersonId"])
    .index("by_org_band", ["orgId", "riskBand"]),

  lcmsPolicies: defineTable({
    orgId: v.id("organizations"),
    code: v.optional(v.string()),
    title: v.string(),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    approverPersonId: v.optional(v.id("lcmsPeople")),
    status: v.union(
      v.literal("draft"),
      v.literal("in_review"),
      v.literal("approved"),
      v.literal("published"),
      v.literal("retired")
    ),
    currentVersionNumber: v.optional(v.number()),
    currentVersionId: v.optional(v.id("lcmsPolicyVersions")),
    effectiveDate: v.optional(v.string()),
    reviewDate: v.optional(v.string()),
    nextReviewDate: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_review", ["orgId", "nextReviewDate"])
    .index("by_org_department", ["orgId", "departmentId"]),

  lcmsPolicyVersions: defineTable({
    orgId: v.id("organizations"),
    policyId: v.id("lcmsPolicies"),
    versionNumber: v.number(),
    content: v.string(),
    changeNote: v.optional(v.string()),
    status: v.union(v.literal("draft"), v.literal("approved"), v.literal("superseded")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_policy", ["orgId", "policyId"])
    .index("by_org_policy_version", ["orgId", "policyId", "versionNumber"]),

  lcmsDocuments: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    type: v.union(
      v.literal("licence"),
      v.literal("policy"),
      v.literal("evidence"),
      v.literal("audit"),
      v.literal("other")
    ),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    linkedEntityType: v.optional(v.string()),
    linkedEntityId: v.optional(v.string()),
    visibility: v.union(v.literal("org"), v.literal("department"), v.literal("restricted")),
    status: v.union(v.literal("draft"), v.literal("active"), v.literal("archived")),
    currentVersionId: v.optional(v.id("lcmsDocumentVersions")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_entity", ["orgId", "linkedEntityType", "linkedEntityId"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_status", ["orgId", "status"]),

  lcmsDocumentVersions: defineTable({
    orgId: v.id("organizations"),
    documentId: v.id("lcmsDocuments"),
    versionNumber: v.number(),
    changeNote: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.number()),
    isCurrent: v.boolean(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_document", ["orgId", "documentId"])
    .index("by_org_document_version", ["orgId", "documentId", "versionNumber"]),

  lcmsDocumentFiles: defineTable({
    orgId: v.id("organizations"),
    documentId: v.id("lcmsDocuments"),
    versionId: v.id("lcmsDocumentVersions"),
    fileKey: v.string(),
    fileName: v.string(),
    mimeType: v.optional(v.string()),
    size: v.optional(v.number()),
    checksum: v.optional(v.string()),
    uploadedBy: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_document", ["orgId", "documentId"])
    .index("by_org_version", ["orgId", "versionId"])
    .index("by_org_file_key", ["orgId", "fileKey"]),

  lcmsComplianceItems: defineTable({
    orgId: v.id("organizations"),
    requirement: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    frequency: v.union(
      v.literal("one_off"),
      v.literal("monthly"),
      v.literal("quarterly"),
      v.literal("annual"),
      v.literal("biennial"),
      v.literal("continuous")
    ),
    dueDate: v.optional(v.string()),
    nextReviewDate: v.optional(v.string()),
    status: v.union(
      v.literal("compliant"),
      v.literal("at_risk"),
      v.literal("non_compliant"),
      v.literal("not_assessed")
    ),
    likelihood: v.optional(v.number()),
    impact: v.optional(v.number()),
    score: v.optional(v.number()),
    band: v.optional(v.union(v.literal("green"), v.literal("amber"), v.literal("red"))),
    lastAssessedAt: v.optional(v.number()),
    currentDocumentId: v.optional(v.id("lcmsDocuments")),
    // Legal obligations register fields. All optional so existing compliance
    // items remain valid and can be enriched incrementally.
    obligationCode: v.optional(v.string()),
    legalSource: v.optional(v.string()),
    jurisdiction: v.optional(v.string()),
    regulator: v.optional(v.string()),
    obligationType: v.optional(v.string()),
    applicability: v.optional(v.string()),
    scope: v.optional(v.string()),
    controlDescription: v.optional(v.string()),
    evidenceRequired: v.optional(v.string()),
    sourceDocumentId: v.optional(v.id("lcmsDocuments")),
    sourceUrl: v.optional(v.string()),
    effectiveDate: v.optional(v.string()),
    lastReviewedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_due", ["orgId", "dueDate"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_band", ["orgId", "band"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_owner", ["orgId", "ownerPersonId"])
    .index("by_org_code", ["orgId", "obligationCode"])
    .index("by_org_review", ["orgId", "nextReviewDate"]),

  lcmsRiskConfigs: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    active: v.boolean(),
    scaleMin: v.number(),
    scaleMax: v.number(),
    likelihoodLabels: v.array(v.string()),
    impactLabels: v.array(v.string()),
    greenMax: v.number(),
    amberMax: v.number(),
    version: v.number(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_active", ["orgId", "active"])
    .index("by_org_version", ["orgId", "version"]),

  lcmsRiskAssessments: defineTable({
    orgId: v.id("organizations"),
    complianceItemId: v.id("lcmsComplianceItems"),
    likelihood: v.number(),
    impact: v.number(),
    score: v.number(),
    band: v.union(v.literal("green"), v.literal("amber"), v.literal("red")),
    configId: v.optional(v.id("lcmsRiskConfigs")),
    configSnapshot: v.optional(v.any()),
    assessedBy: v.id("users"),
    assessedAt: v.number(),
    note: v.optional(v.string()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_item", ["orgId", "complianceItemId"])
    .index("by_org_item_assessed", ["orgId", "complianceItemId", "assessedAt"]),

  lcmsAssessmentTemplates: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    description: v.optional(v.string()),
    category: v.optional(v.string()),
    version: v.number(),
    active: v.boolean(),
    questions: v.array(
      v.object({
        id: v.string(),
        prompt: v.string(),
        guidance: v.optional(v.string()),
        weight: v.number(),
        correctiveAction: v.optional(v.string()),
      })
    ),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_active", ["orgId", "active"]),

  lcmsAssessments: defineTable({
    orgId: v.id("organizations"),
    templateId: v.id("lcmsAssessmentTemplates"),
    templateVersion: v.number(),
    title: v.string(),
    period: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("reviewed")
    ),
    departmentId: v.optional(v.id("departments")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    obligationId: v.optional(v.id("lcmsComplianceItems")),
    dueDate: v.optional(v.string()),
    questionCount: v.number(),
    answeredCount: v.number(),
    score: v.optional(v.number()),
    maxScore: v.optional(v.number()),
    percentage: v.optional(v.number()),
    riskBand: v.optional(v.union(v.literal("green"), v.literal("amber"), v.literal("red"))),
    completedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_template", ["orgId", "templateId"])
    .index("by_org_period", ["orgId", "period"]),

  lcmsAiExtractions: defineTable({
    orgId: v.id("organizations"),
    kind: v.union(v.literal("policy"), v.literal("obligations")),
    status: v.union(
      v.literal("pending"),
      v.literal("applied"),
      v.literal("dismissed"),
      v.literal("failed")
    ),
    inputType: v.union(v.literal("text"), v.literal("document")),
    documentId: v.optional(v.id("lcmsDocuments")),
    fileName: v.optional(v.string()),
    inputExcerpt: v.optional(v.string()),
    result: v.any(),
    model: v.optional(v.string()),
    confidence: v.optional(v.number()),
    warnings: v.array(v.string()),
    error: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    appliedBy: v.optional(v.id("users")),
    appliedAt: v.optional(v.number()),
    targetIds: v.optional(v.array(v.string())),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_kind", ["orgId", "kind"])
    .index("by_org_created", ["orgId", "createdAt"]),

  lcmsAssessmentAnswers: defineTable({
    orgId: v.id("organizations"),
    assessmentId: v.id("lcmsAssessments"),
    questionId: v.string(),
    prompt: v.string(),
    weight: v.number(),
    answer: v.union(
      v.literal("yes"),
      v.literal("partial"),
      v.literal("no"),
      v.literal("not_applicable")
    ),
    score: v.number(),
    maxScore: v.number(),
    notes: v.optional(v.string()),
    evidenceDocumentId: v.optional(v.id("lcmsDocuments")),
    actionId: v.optional(v.id("lcmsActions")),
    answeredBy: v.optional(v.id("users")),
    answeredAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_assessment", ["orgId", "assessmentId"])
    .index("by_org_assessment_question", ["orgId", "assessmentId", "questionId"])
    .index("by_org_action", ["orgId", "actionId"]),

  lcmsAudits: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    auditType: v.union(v.literal("internal"), v.literal("external"), v.literal("regulatory")),
    scope: v.optional(v.string()),
    auditorName: v.optional(v.string()),
    auditorPersonId: v.optional(v.id("lcmsPeople")),
    startDate: v.string(),
    endDate: v.optional(v.string()),
    status: v.union(
      v.literal("planned"),
      v.literal("in_progress"),
      v.literal("completed"),
      v.literal("closed")
    ),
    overallRating: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    deletedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_start", ["orgId", "startDate"]),

  lcmsFindings: defineTable({
    orgId: v.id("organizations"),
    auditId: v.id("lcmsAudits"),
    complianceItemId: v.optional(v.id("lcmsComplianceItems")),
    finding: v.string(),
    severity: v.union(v.literal("low"), v.literal("medium"), v.literal("high"), v.literal("critical")),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    dueDate: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("in_progress"), v.literal("closed")),
    evidenceDocumentId: v.optional(v.id("lcmsDocuments")),
    closedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_audit", ["orgId", "auditId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_due", ["orgId", "dueDate"])
    .index("by_org_owner", ["orgId", "ownerPersonId"]),

  lcmsActions: defineTable({
    orgId: v.id("organizations"),
    findingId: v.optional(v.id("lcmsFindings")),
    obligationId: v.optional(v.id("lcmsComplianceItems")),
    title: v.string(),
    description: v.optional(v.string()),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    priority: v.optional(v.union(v.literal("low"), v.literal("normal"), v.literal("high"), v.literal("urgent"))),
    actionType: v.optional(v.string()),
    source: v.optional(v.string()),
    evidenceRequired: v.optional(v.boolean()),
    dueDate: v.optional(v.string()),
    status: v.union(v.literal("open"), v.literal("in_progress"), v.literal("completed"), v.literal("verified")),
    completedAt: v.optional(v.number()),
    verifiedBy: v.optional(v.id("users")),
    verifiedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_finding", ["orgId", "findingId"])
    .index("by_org_obligation", ["orgId", "obligationId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_due", ["orgId", "dueDate"])
    .index("by_org_owner", ["orgId", "ownerPersonId"]),

  lcmsPeople: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    title: v.optional(v.string()),
    departmentId: v.optional(v.id("departments")),
    userId: v.optional(v.id("users")),
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_email", ["orgId", "email"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_user", ["orgId", "userId"]),

  lcmsDepartmentRoles: defineTable({
    orgId: v.id("organizations"),
    departmentId: v.id("departments"),
    personId: v.id("lcmsPeople"),
    role: v.union(v.literal("head"), v.literal("compliance_lead"), v.literal("approver"), v.literal("viewer")),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_person", ["orgId", "personId"]),

  lcmsEvents: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    type: v.union(v.literal("inspection"), v.literal("audit"), v.literal("training"), v.literal("review"), v.literal("other")),
    date: v.string(),
    endDate: v.optional(v.string()),
    ownerPersonId: v.optional(v.id("lcmsPeople")),
    departmentId: v.optional(v.id("departments")),
    linkedEntityType: v.optional(v.string()),
    linkedEntityId: v.optional(v.string()),
    status: v.union(v.literal("planned"), v.literal("completed"), v.literal("cancelled")),
    notes: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_date", ["orgId", "date"])
    .index("by_org_status", ["orgId", "status"]),

  lcmsObligationDepartments: defineTable({
    orgId: v.id("organizations"),
    obligationId: v.id("lcmsComplianceItems"),
    departmentId: v.id("departments"),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_obligation", ["orgId", "obligationId"])
    .index("by_org_department", ["orgId", "departmentId"]),

  lcmsEvidenceLinks: defineTable({
    orgId: v.id("organizations"),
    documentId: v.id("lcmsDocuments"),
    entityType: v.string(),
    entityId: v.string(),
    evidenceType: v.optional(v.string()),
    status: v.union(v.literal("pending"), v.literal("accepted"), v.literal("rejected"), v.literal("expired")),
    linkedBy: v.id("users"),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    notes: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_entity", ["orgId", "entityType", "entityId"])
    .index("by_org_document", ["orgId", "documentId"])
    .index("by_org_status", ["orgId", "status"]),

  lcmsResponsibilities: defineTable({
    orgId: v.id("organizations"),
    entityType: v.string(),
    entityId: v.string(),
    personId: v.optional(v.id("lcmsPeople")),
    departmentId: v.optional(v.id("departments")),
    role: v.union(
      v.literal("owner"),
      v.literal("approver"),
      v.literal("reviewer"),
      v.literal("evidence_custodian")
    ),
    assignedBy: v.id("users"),
    assignedAt: v.number(),
    active: v.boolean(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_entity", ["orgId", "entityType", "entityId"])
    .index("by_org_person", ["orgId", "personId"])
    .index("by_org_department", ["orgId", "departmentId"])
    .index("by_org_active", ["orgId", "active"]),

  lcmsRecordHistory: defineTable({
    orgId: v.id("organizations"),
    entityType: v.string(),
    entityId: v.string(),
    action: v.string(),
    before: v.optional(v.any()),
    after: v.optional(v.any()),
    changedBy: v.id("users"),
    changedAt: v.number(),
    metadata: v.optional(v.any()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_entity", ["orgId", "entityType", "entityId"])
    .index("by_org_changed", ["orgId", "changedAt"]),

  lcmsNotificationRules: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    entityType: v.union(
      v.literal("all"),
      v.literal("licence"),
      v.literal("policy"),
      v.literal("obligation"),
      v.literal("action"),
      v.literal("finding"),
      v.literal("audit")
    ),
    leadDays: v.number(),
    escalateAfterDays: v.number(),
    channels: v.array(v.union(v.literal("email"), v.literal("sms"), v.literal("in_app"))),
    recipientRoles: v.array(v.string()),
    recipientPersonIds: v.array(v.id("lcmsPeople")),
    escalationRoles: v.array(v.string()),
    escalationPersonIds: v.array(v.id("lcmsPeople")),
    active: v.boolean(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_active", ["orgId", "active"]),

  lcmsNotificationQueue: defineTable({
    orgId: v.id("organizations"),
    ruleId: v.id("lcmsNotificationRules"),
    ruleName: v.string(),
    entityType: v.string(),
    entityId: v.string(),
    entityTitle: v.string(),
    dueDate: v.string(),
    level: v.union(v.literal("reminder"), v.literal("escalation")),
    channel: v.union(v.literal("email"), v.literal("sms"), v.literal("in_app")),
    recipientUserId: v.optional(v.id("users")),
    recipientName: v.string(),
    recipientEmail: v.optional(v.string()),
    recipientPhone: v.optional(v.string()),
    dedupeKey: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("sent"),
      v.literal("failed"),
      v.literal("skipped")
    ),
    attempts: v.number(),
    nextAttemptAt: v.number(),
    claimedAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_dedupe", ["dedupeKey"])
    .index("by_status_next", ["status", "nextAttemptAt"]),

  lcmsReminderLog: defineTable({
    orgId: v.id("organizations"),
    entityType: v.string(),
    entityId: v.string(),
    kind: v.string(),
    channel: v.union(v.literal("email"), v.literal("sms"), v.literal("in_app")),
    recipient: v.string(),
    recipientUserId: v.optional(v.id("users")),
    ruleId: v.optional(v.id("lcmsNotificationRules")),
    ruleName: v.optional(v.string()),
    level: v.optional(v.string()),
    attempt: v.optional(v.number()),
    dedupeKey: v.string(),
    sentAt: v.number(),
    status: v.union(v.literal("sent"), v.literal("failed"), v.literal("skipped")),
    error: v.optional(v.string()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_entity", ["orgId", "entityType", "entityId"])
    .index("by_dedupe", ["dedupeKey"])
    .index("by_org_sent", ["orgId", "sentAt"]),

  checklistItems: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    kind: v.union(v.literal("onboarding"), v.literal("offboarding")),
    title: v.string(),
    done: v.boolean(),
    doneBy: v.optional(v.id("users")),
    doneAt: v.optional(v.number()),
    sortOrder: v.number(),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_user", ["orgId", "userId"]),

  carLogs: defineTable({
    orgId: v.id("organizations"),
    vehicleReg: v.string(),
    category: v.union(v.literal("repair"), v.literal("insurance"), v.literal("service")),
    description: v.string(),
    vendor: v.optional(v.string()),
    amount: v.number(),
    logDate: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    requestedBy: v.id("users"),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.string()),
    note: v.optional(v.string()),
    requisitionNo: v.optional(v.string()),
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  pettyCash: defineTable({
    orgId: v.id("organizations"),
    requestedBy: v.id("users"),
    amount: v.number(),
    purpose: v.string(),
    dateNeeded: v.string(),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("paid")
    ),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.string()),
    paidAt: v.optional(v.string()),
    note: v.optional(v.string()),
    requisitionNo: v.optional(v.string()),
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  meetings: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    agenda: v.optional(v.string()),
    location: v.optional(v.string()),
    scheduledAt: v.string(),
    attendeeIds: v.array(v.id("users")),
    directorId: v.optional(v.id("users")),
    status: v.union(v.literal("scheduled"), v.literal("completed"), v.literal("cancelled")),
    createdBy: v.id("users"),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  minutes: defineTable({
    orgId: v.id("organizations"),
    meetingId: v.optional(v.id("meetings")),
    title: v.string(),
    meetingDate: v.optional(v.string()),
    attendeesText: v.optional(v.string()),
    points: v.string(),
    content: v.string(),
    fileName: v.optional(v.string()),
    fileId: v.optional(v.id("_storage")),
    fileUrl: v.optional(v.string()),
    fileKey: v.optional(v.string()),
    aiGenerated: v.boolean(),
    status: v.union(v.literal("draft"), v.literal("final")),
    writtenBy: v.id("users"),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  profileRequests: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    field: v.union(v.literal("name"), v.literal("email")),
    currentValue: v.optional(v.string()),
    requestedValue: v.string(),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  annualReset: defineTable({
    orgId: v.id("organizations"),
    year: v.number(),
    runAt: v.optional(v.number()),
  }),

  subscriptions: defineTable({
    orgId: v.id("organizations"),
    plan: v.union(
      v.literal("starter"),
      v.literal("professional"),
      v.literal("enterprise")
    ),
    billingCycle: v.union(v.literal("monthly"), v.literal("annual")),
    status: v.union(v.literal("trial"), v.literal("active"), v.literal("canceled"), v.literal("past_due")),
    trialEndsAt: v.optional(v.number()),
    currentPeriodEnd: v.optional(v.number()),
    // When the super admin marked the subscription past due (not the period end).
    pastDueSince: v.optional(v.number()),
    cancelAtPeriodEnd: v.boolean(),
    userCount: v.number(),
    startedAt: v.number(),
  }).index("by_org", ["orgId"]),

  // Independently billed add-on modules (currently LCMS). Kept separate from
  // the core Office Manager subscription so a module can be active, past due
  // or canceled without blocking unrelated modules.
  moduleSubscriptions: defineTable({
    orgId: v.id("organizations"),
    module: v.string(),
    plan: v.string(),
    status: v.union(v.literal("trial"), v.literal("active"), v.literal("past_due"), v.literal("canceled")),
    trialEndsAt: v.optional(v.number()),
    currentPeriodEnd: v.optional(v.number()),
    pastDueSince: v.optional(v.number()),
    cancelAtPeriodEnd: v.boolean(),
    seats: v.optional(v.number()),
    startedAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_module", ["orgId", "module"])
    .index("by_module_status", ["module", "status"]),

  rateLimitBuckets: defineTable({
    key: v.string(),
    windowStart: v.number(),
    count: v.number(),
  }).index("by_key", ["key"]),

  migrations: defineTable({
    name: v.string(),
    runAt: v.number(),
  }).index("by_name", ["name"]),

  payrolls: defineTable({
    orgId: v.id("organizations"),
    month: v.number(),
    year: v.number(),
    runBy: v.id("users"),
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    createdAt: v.number(),
    paidAt: v.optional(v.number()),
    paidBy: v.optional(v.id("users")),
    paymentMethod: v.optional(v.string()),
    payslips: v.array(
      v.object({
        userId: v.optional(v.id("users")),
        casualId: v.optional(v.id("casuals")),
        personType: v.optional(v.union(v.literal("employee"), v.literal("casual"))),
        name: v.string(),
        employeeNumber: v.optional(v.string()),
        role: v.string(),
        employmentType: v.optional(
          v.union(v.literal("permanent"), v.literal("permanent_pensionable"), v.literal("casual"))
        ),
        basicSalary: v.number(),
        allowances: v.number(),
        perDiem: v.optional(v.number()),
        overtimeHours: v.optional(v.number()),
        overtimeRate: v.optional(v.number()),
        overtimePay: v.optional(v.number()),
        bonus: v.optional(v.number()),
        leaveDaysPayout: v.number(),
        daysWorked: v.optional(v.number()),
        dailyRate: v.optional(v.number()),
        statutory: v.optional(v.boolean()),
        grossPay: v.number(),
        nssf: v.number(),
        nssfTier1: v.optional(v.number()),
        nssfTier2: v.optional(v.number()),
        sha: v.number(),
        housingLevy: v.number(),
        pension: v.optional(v.number()),
        taxablePay: v.optional(v.number()),
        incomeTax: v.optional(v.number()),
        personalRelief: v.optional(v.number()),
        paye: v.number(),
        helb: v.number(),
        loanRepayment: v.optional(v.number()),
        loanId: v.optional(v.id("staffLoans")),
        otherDeductions: v.optional(v.number()),
        totalDeductions: v.number(),
        netPay: v.number(),
      })
    ),
  })
    .index("by_org_month_year", ["orgId", "month", "year"])
    .index("by_org", ["orgId"]),

  staffLoans: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    kind: v.union(v.literal("loan"), v.literal("advance")),
    principal: v.number(),
    balance: v.number(),
    monthlyDeduction: v.number(),
    description: v.optional(v.string()),
    active: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_user", ["orgId", "userId"]),

  casualAttendance: defineTable({
    orgId: v.id("organizations"),
    casualId: v.id("casuals"),
    date: v.string(),
    days: v.number(),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_casual", ["orgId", "casualId"]),

  assets: defineTable({
    orgId: v.id("organizations"),
    tag: v.string(),
    name: v.string(),
    category: v.optional(v.string()),
    serialNumber: v.optional(v.string()),
    condition: v.optional(v.string()),
    status: v.union(
      v.literal("available"),
      v.literal("assigned"),
      v.literal("maintenance"),
      v.literal("retired")
    ),
    currentHolderId: v.optional(v.id("users")),
    currentHolderName: v.optional(v.string()),
    currentCheckedOutAt: v.optional(v.number()),
    active: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_tag", ["orgId", "tag"]),

  assetMovements: defineTable({
    orgId: v.id("organizations"),
    assetId: v.id("assets"),
    assetName: v.string(),
    assetTag: v.string(),
    action: v.union(v.literal("checkout"), v.literal("checkin")),
    holderId: v.id("users"),
    holderName: v.string(),
    recordedBy: v.optional(v.id("users")),
    recordedByName: v.optional(v.string()),
    at: v.number(),
    destination: v.optional(v.string()),
    condition: v.optional(v.string()),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_asset", ["orgId", "assetId"])
    .index("by_org_holder", ["orgId", "holderId"]),

  casuals: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    phone: v.optional(v.string()),
    idNumber: v.optional(v.string()),
    dailyRate: v.number(),
    active: v.boolean(),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  notifications: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    type: v.string(),
    title: v.string(),
    body: v.optional(v.string()),
    link: v.optional(v.string()),
    read: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_user_unread", ["userId", "read"])
    .index("by_user_created", ["userId", "createdAt"])
    .index("by_org", ["orgId"]),

  contacts: defineTable({
    orgId: v.id("organizations"),
    type: v.union(v.literal("customer"), v.literal("supplier")),
    // Auto-assigned reference, e.g. CUS-0001 / SUP-0001.
    number: v.optional(v.string()),
    name: v.string(),
    // Legal / business name (falls back to `name` when absent).
    legalName: v.optional(v.string()),
    contactPerson: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    company: v.optional(v.string()),
    address: v.optional(v.string()),
    tin: v.optional(v.string()),
    // Payment terms in days (e.g. 30).
    paymentTerms: v.optional(v.number()),
    creditLimit: v.optional(v.number()),
    notes: v.optional(v.string()),
    active: v.optional(v.boolean()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_type", ["orgId", "type"]),

  invoices: defineTable({
    orgId: v.id("organizations"),
    contactId: v.id("contacts"),
    number: v.string(),
    issueDate: v.string(),
    dueDate: v.string(),
    status: v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("partially_paid"),
      v.literal("paid"),
      v.literal("overdue"),
      v.literal("cancelled"),
      v.literal("void")
    ),
    // Amount settled by receipts/credit notes (sub-ledger). Balance = total − amountPaid.
    amountPaid: v.optional(v.number()),
    // Optional management dimensions.
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    lineItems: v.array(
      v.object({
        description: v.string(),
        qty: v.number(),
        unitPrice: v.number(),
        taxRate: v.number(),
      })
    ),
    note: v.optional(v.string()),
    paymentDetails: v.optional(v.string()),
    terms: v.optional(v.string()),
    subtotal: v.number(),
    taxTotal: v.number(),
    total: v.number(),
    recurringFrequency: v.optional(
      v.union(v.literal("weekly"), v.literal("monthly"), v.literal("quarterly"), v.literal("yearly"))
    ),
    recurringActive: v.optional(v.boolean()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
    // eTIMS (KRA) submission state.
    etimsStatus: v.optional(
      v.union(v.literal("not_sent"), v.literal("pending"), v.literal("submitted"), v.literal("failed"))
    ),
    etimsControlNumber: v.optional(v.string()),
    etimsQrData: v.optional(v.string()),
    etimsSubmittedAt: v.optional(v.number()),
    etimsError: v.optional(v.string()),
    // Payment-reminder (dunning) bookkeeping.
    remLastAt: v.optional(v.number()),
    remCount: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_contact", ["orgId", "contactId"]),

  bills: defineTable({
    orgId: v.id("organizations"),
    contactId: v.id("contacts"),
    number: v.string(),
    billDate: v.string(),
    dueDate: v.string(),
    amount: v.number(),
    vatRate: v.optional(v.number()),
    description: v.optional(v.string()),
    status: v.union(
      v.literal("draft"),
      v.literal("received"),
      v.literal("pending"),
      v.literal("partially_paid"),
      v.literal("paid"),
      v.literal("overdue"),
      v.literal("void")
    ),
    // Amount settled by payments/debit notes (sub-ledger). Balance = amount − amountPaid.
    amountPaid: v.optional(v.number()),
    // Optional management dimensions.
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    paidAt: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_contact", ["orgId", "contactId"]),

  // Receipts (money in from a customer) and payments (money out to a supplier).
  payments: defineTable({
    orgId: v.id("organizations"),
    contactId: v.id("contacts"),
    kind: v.union(v.literal("receipt"), v.literal("payment")),
    date: v.string(),
    amount: v.number(),
    method: v.union(v.literal("bank"), v.literal("mpesa"), v.literal("cash")),
    // Cash/bank/M-Pesa ledger account debited (receipt) or credited (payment).
    accountCode: v.string(),
    reference: v.optional(v.string()),
    notes: v.optional(v.string()),
    journalId: v.optional(v.id("journals")),
    createdBy: v.optional(v.id("users")),
    createdByName: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_contact", ["orgId", "contactId"]),

  // Credit notes (sales) / debit notes (purchases) — adjust what is owed.
  creditNotes: defineTable({
    orgId: v.id("organizations"),
    contactId: v.id("contacts"),
    kind: v.union(v.literal("sales_credit"), v.literal("purchase_debit")),
    number: v.string(),
    issueDate: v.string(),
    amount: v.number(),
    taxRate: v.optional(v.number()),
    subtotal: v.number(),
    taxTotal: v.number(),
    total: v.number(),
    reason: v.optional(v.string()),
    // Optional revenue / expense accounts (defaults applied when absent).
    revenueAccountCode: v.optional(v.string()),
    expenseAccountCode: v.optional(v.string()),
    status: v.union(v.literal("draft"), v.literal("issued"), v.literal("void")),
    journalId: v.optional(v.id("journals")),
    createdBy: v.optional(v.id("users")),
    createdByName: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_contact", ["orgId", "contactId"]),

  // Open-item allocations: how much of a payment/credit note settles an invoice/bill.
  allocations: defineTable({
    orgId: v.id("organizations"),
    // The settled open item (exactly one is set).
    invoiceId: v.optional(v.id("invoices")),
    billId: v.optional(v.id("bills")),
    amount: v.number(),
    // The settler (exactly one is set).
    paymentId: v.optional(v.id("payments")),
    creditNoteId: v.optional(v.id("creditNotes")),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_payment", ["paymentId"])
    .index("by_credit_note", ["creditNoteId"])
    .index("by_invoice", ["invoiceId"])
    .index("by_bill", ["billId"]),

  storedFiles: defineTable({
    orgId: v.id("organizations"),
    storageId: v.optional(v.id("_storage")),
    url: v.optional(v.string()),
    key: v.optional(v.string()),
    name: v.optional(v.string()),
    size: v.optional(v.number()),
    type: v.optional(v.string()),
    encrypted: v.optional(v.boolean()),
    encKeyEnc: v.optional(v.string()),
    encIv: v.optional(v.string()),
    scanStatus: v.optional(
      v.union(v.literal("pending"), v.literal("clean"), v.literal("infected"), v.literal("error"))
    ),
    scanReason: v.optional(v.string()),
    kind: v.union(
      v.literal("logo"),
      v.literal("minutes"),
      v.literal("task"),
      v.literal("lcms"),
      v.literal("other")
    ),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_storage", ["storageId"])
    .index("by_key", ["key"]),

  tasks: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    description: v.string(),
    priority: v.union(v.literal("low"), v.literal("normal"), v.literal("high"), v.literal("urgent")),
    dueDate: v.optional(v.string()),
    status: v.union(
      v.literal("open"),
      v.literal("in_progress"),
      v.literal("submitted"),
      v.literal("acknowledged"),
      v.literal("reopened"),
      v.literal("cancelled")
    ),
    createdBy: v.id("users"),
    assigneeId: v.id("users"),
    acknowledgedBy: v.optional(v.id("users")),
    acknowledgedAt: v.optional(v.string()),
    remark: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_assignee", ["orgId", "assigneeId"])
    .index("by_org_creator", ["orgId", "createdBy"]),

  taskUpdates: defineTable({
    orgId: v.id("organizations"),
    taskId: v.id("tasks"),
    userId: v.id("users"),
    kind: v.union(v.literal("report"), v.literal("comment")),
    description: v.optional(v.string()),
    doing: v.optional(v.string()),
    location: v.optional(v.string()),
    photos: v.array(v.object({ url: v.string(), name: v.string(), key: v.optional(v.string()) })),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_task", ["taskId"]),

  pettyCashBudgets: defineTable({
    orgId: v.id("organizations"),
    period: v.string(),
    amount: v.number(),
    setBy: v.id("users"),
    setAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_period", ["orgId", "period"]),

  ledgerAccounts: defineTable({
    orgId: v.id("organizations"),
    code: v.string(),
    name: v.string(),
    type: v.union(
      v.literal("asset"),
      v.literal("liability"),
      v.literal("equity"),
      v.literal("income"),
      v.literal("cost_of_sales"),
      v.literal("expense")
    ),
    group: v.string(),
    // Hierarchical chart of accounts: the parent account code, if any.
    parentCode: v.optional(v.string()),
    // Balance-sheet classification (current vs non-current).
    category: v.optional(v.union(v.literal("current"), v.literal("non_current"))),
    // Control accounts are referenced by the posting engine (AR, AP, bank, tax…).
    control: v.optional(
      v.union(
        v.literal("ar"),
        v.literal("ap"),
        v.literal("bank"),
        v.literal("cash"),
        v.literal("vat_input"),
        v.literal("vat_output"),
        v.literal("retained_earnings"),
        v.literal("suspense")
      )
    ),
    // Tax treatment: "vat_16" | "vat_8" | "zero_rated" | "exempt" | "out_of_scope" | "none".
    taxTreatment: v.optional(v.string()),
    description: v.optional(v.string()),
    isCash: v.optional(v.boolean()),
    isVat: v.optional(v.boolean()),
    statutory: v.optional(v.boolean()),
    // Seeded accounts are flagged so the UI can warn before editing codes.
    builtIn: v.optional(v.boolean()),
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_code", ["orgId", "code"]),

  accountingPeriods: defineTable({
    orgId: v.id("organizations"),
    period: v.string(),
    label: v.string(),
    start: v.string(),
    end: v.string(),
    status: v.union(
      v.literal("open"),
      v.literal("pending_close"),
      v.literal("closed"),
      v.literal("locked"),
      v.literal("future")
    ),
    lockedAt: v.optional(v.string()),
    lockedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_period", ["orgId", "period"]),

  journals: defineTable({
    orgId: v.id("organizations"),
    date: v.string(),
    period: v.string(),
    ref: v.string(),
    source: v.union(
      v.literal("opening"),
      v.literal("invoice"),
      v.literal("bill"),
      v.literal("receipt"),
      v.literal("payment"),
      v.literal("credit_note"),
      v.literal("asset"),
      v.literal("recurring"),
      v.literal("payroll"),
      v.literal("petty_cash"),
      v.literal("petty_cash_fund"),
      v.literal("car_log"),
      v.literal("bank"),
      v.literal("vat"),
      v.literal("depreciation"),
      v.literal("consultation"),
      v.literal("manual")
    ),
    sourceId: v.optional(v.string()),
    description: v.string(),
    lines: v.array(
      v.object({
        accountCode: v.string(),
        debit: v.number(),
        credit: v.number(),
        memo: v.optional(v.string()),
        // Management dimensions (optional) carried on the posting line.
        costCenterCode: v.optional(v.string()),
        projectId: v.optional(v.id("projects")),
      })
    ),
    postedBy: v.optional(v.id("users")),
    postedByName: v.optional(v.string()),
    postedAt: v.number(),
    reversedBy: v.optional(v.id("journals")),
    reversesId: v.optional(v.id("journals")),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_period", ["orgId", "period"])
    .index("by_source", ["orgId", "source", "sourceId"]),

  bankLines: defineTable({
    orgId: v.id("organizations"),
    // Linked ledger account (the cash/bank account this movement belongs to).
    accountCode: v.string(),
    // Optional link to the bank/M-Pesa account entity.
    bankAccountId: v.optional(v.id("bankAccounts")),
    date: v.string(),
    description: v.string(),
    // Signed: positive = money in, negative = money out.
    amount: v.number(),
    reference: v.optional(v.string()),
    // unmatched | partially_matched | matched | ignored | reconciled
    status: v.union(
      v.literal("unmatched"),
      v.literal("partially_matched"),
      v.literal("matched"),
      v.literal("ignored"),
      v.literal("reconciled")
    ),
    // How the line entered the system: import | manual | transfer | receipt | payment
    source: v.optional(v.string()),
    // Original 1:1 journal link (legacy + quick matches).
    journalId: v.optional(v.id("journals")),
    ruleId: v.optional(v.id("bankRules")),
    notes: v.optional(v.string()),
    importRef: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_account", ["orgId", "accountCode"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_account_date", ["orgId", "accountCode", "date"]),

  // Bank and M-Pesa accounts (M-Pesa is modelled as a cash/bank account).
  bankAccounts: defineTable({
    orgId: v.id("organizations"),
    kind: v.union(v.literal("bank"), v.literal("mpesa")),
    name: v.string(),
    bankName: v.optional(v.string()),
    accountNumber: v.optional(v.string()),
    currency: v.string(),
    openingBalance: v.number(),
    // The ledger account (asset, isCash) this bank account posts to.
    accountCode: v.string(),
    // M-Pesa specifics.
    paybill: v.optional(v.string()),
    till: v.optional(v.string()),
    businessNumber: v.optional(v.string()),
    active: v.boolean(),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_active", ["orgId", "active"]),

  // Allocations linking a bank statement line to book entries (1:1 and 1:many).
  bankLineMatches: defineTable({
    orgId: v.id("organizations"),
    bankLineId: v.id("bankLines"),
    amount: v.number(),
    journalId: v.optional(v.id("journals")),
    // Optional link to the sub-ledger document that created the journal.
    paymentId: v.optional(v.id("payments")),
    creditNoteId: v.optional(v.id("creditNotes")),
    note: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
    createdByName: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_line", ["bankLineId"]),

  // Money moved between two of the company's own accounts.
  bankTransfers: defineTable({
    orgId: v.id("organizations"),
    date: v.string(),
    fromAccountCode: v.string(),
    toAccountCode: v.string(),
    amount: v.number(),
    reference: v.optional(v.string()),
    notes: v.optional(v.string()),
    journalId: v.optional(v.id("journals")),
    createdBy: v.optional(v.id("users")),
    createdByName: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"]),

  // Rules that suggest (or, if enabled, auto-post) a classification.
  bankRules: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    matchField: v.union(v.literal("description"), v.literal("reference")),
    matchType: v.union(v.literal("contains"), v.literal("equals"), v.literal("starts_with")),
    matchValue: v.string(),
    suggestAccountCode: v.string(),
    // Suggest a receipt/payment/expense/transfer classification.
    suggestType: v.optional(v.string()),
    autoPost: v.boolean(),
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  }).index("by_org", ["orgId"]),

  // Reconciliation statements (auditable; never deleted).
  reconciliations: defineTable({
    orgId: v.id("organizations"),
    accountCode: v.string(),
    bankAccountId: v.optional(v.id("bankAccounts")),
    periodStart: v.optional(v.string()),
    periodEnd: v.string(),
    statementClosingBalance: v.number(),
    bookBalance: v.number(),
    outstandingDeposits: v.number(),
    outstandingPayments: v.number(),
    adjustedBalance: v.number(),
    difference: v.number(),
    status: v.union(v.literal("in_progress"), v.literal("completed")),
    adjustmentJournalId: v.optional(v.id("journals")),
    completedBy: v.optional(v.id("users")),
    completedByName: v.optional(v.string()),
    createdAt: v.number(),
    completedAt: v.optional(v.number()),
  }).index("by_org", ["orgId"]),

  // Accounting fixed-asset register (distinct from the operational `assets` register).
  fixedAssets: defineTable({
    orgId: v.id("organizations"),
    tag: v.string(),
    name: v.string(),
    category: v.optional(v.string()),
    purchaseDate: v.string(),
    purchaseCost: v.number(),
    supplierId: v.optional(v.id("contacts")),
    location: v.optional(v.string()),
    custodian: v.optional(v.string()),
    usefulLifeYears: v.number(),
    depreciationMethod: v.union(v.literal("straight_line")),
    residualValue: v.number(),
    accumulatedDepreciation: v.number(),
    status: v.union(
      v.literal("draft"),
      v.literal("purchased"),
      v.literal("active"),
      v.literal("disposed"),
      v.literal("archived")
    ),
    assetAccountCode: v.string(),
    accumDepAccountCode: v.string(),
    depExpenseAccountCode: v.string(),
    purchaseJournalId: v.optional(v.id("journals")),
    disposedDate: v.optional(v.string()),
    disposalProceeds: v.optional(v.number()),
    disposalJournalId: v.optional(v.id("journals")),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_tag", ["orgId", "tag"]),

  // Recurring bills / expenses / journals.
  recurringTransactions: defineTable({
    orgId: v.id("organizations"),
    kind: v.union(v.literal("bill"), v.literal("expense"), v.literal("journal")),
    name: v.string(),
    description: v.optional(v.string()),
    frequency: v.union(v.literal("weekly"), v.literal("monthly"), v.literal("quarterly"), v.literal("yearly")),
    startDate: v.string(),
    endDate: v.optional(v.string()),
    nextRun: v.string(),
    amount: v.number(),
    accountCode: v.optional(v.string()),
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    vatRate: v.optional(v.number()),
    taxTreatment: v.optional(v.string()),
    supplierId: v.optional(v.id("contacts")),
    lines: v.optional(
      v.array(v.object({ accountCode: v.string(), debit: v.number(), credit: v.number(), memo: v.optional(v.string()) }))
    ),
    active: v.boolean(),
    lastRunAt: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  }).index("by_org", ["orgId"]),

  // Month-end close checklist items.
  closeTasks: defineTable({
    orgId: v.id("organizations"),
    period: v.string(),
    key: v.string(),
    label: v.string(),
    status: v.union(v.literal("pending"), v.literal("in_progress"), v.literal("complete"), v.literal("blocked")),
    note: v.optional(v.string()),
    updatedBy: v.optional(v.id("users")),
    updatedByName: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_period", ["orgId", "period"]),

  // Management accounting dimensions.
  costCentres: defineTable({
    orgId: v.id("organizations"),
    code: v.string(),
    name: v.string(),
    type: v.union(
      v.literal("branch"),
      v.literal("department"),
      v.literal("location"),
      v.literal("cost_centre")
    ),
    active: v.boolean(),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_code", ["orgId", "code"]),

  projects: defineTable({
    orgId: v.id("organizations"),
    code: v.string(),
    name: v.string(),
    customerId: v.optional(v.id("contacts")),
    startDate: v.optional(v.string()),
    endDate: v.optional(v.string()),
    budget: v.number(),
    status: v.union(
      v.literal("draft"),
      v.literal("active"),
      v.literal("on_hold"),
      v.literal("completed")
    ),
    active: v.boolean(),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_code", ["orgId", "code"]),

  budgets: defineTable({
    orgId: v.id("organizations"),
    // "YYYY" (annual) or "YYYY-MM" (monthly).
    period: v.string(),
    frequency: v.union(v.literal("annual"), v.literal("monthly")),
    accountCode: v.string(),
    costCenterCode: v.optional(v.string()),
    projectId: v.optional(v.id("projects")),
    amount: v.number(),
    note: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_period", ["orgId", "period"]),

  dimensionRequirements: defineTable({
    orgId: v.id("organizations"),
    accountCode: v.string(),
    requireCostCentre: v.boolean(),
    requireProject: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_account", ["orgId", "accountCode"]),

  // Monotonic per-org sequence counters (document numbering).
  counters: defineTable({
    orgId: v.id("organizations"),
    key: v.string(),
    value: v.number(),
  }).index("by_org_key", ["orgId", "key"]),

  // Centralised, configurable tax rates (VAT, PAYE, NSSF, SHIF, Housing Levy, HELB, WHT…).
  taxConfigs: defineTable({
    orgId: v.id("organizations"),
    code: v.string(),
    name: v.string(),
    // Percentage rate (e.g. 16 for 16%).
    rate: v.number(),
    effectiveDate: v.string(),
    // Where the tax posts: an input (asset) account, output (liability) account
    // and the liability account used for withholding, where applicable.
    inputAccountCode: v.optional(v.string()),
    outputAccountCode: v.optional(v.string()),
    liabilityAccountCode: v.optional(v.string()),
    active: v.boolean(),
    notes: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_code", ["orgId", "code"]),


  calendarConnections: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.union(v.literal("google"), v.literal("microsoft")),
    email: v.optional(v.string()),
    accessToken: v.string(),
    refreshToken: v.optional(v.string()),
    expiresAt: v.number(),
    scope: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("error")),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_org", ["orgId"])
    .index("by_user_provider", ["userId", "provider"]),

  calendarEvents: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.string(),
    sourceType: v.string(),
    sourceId: v.string(),
    externalEventId: v.string(),
    calendarId: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_source", ["sourceType", "sourceId"])
    .index("by_user", ["userId"]),

  calendarSyncJobs: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.string(),
    sourceType: v.string(),
    sourceId: v.string(),
    action: v.union(v.literal("upsert"), v.literal("delete")),
    status: v.union(
      v.literal("pending"),
      v.literal("processing"),
      v.literal("done"),
      v.literal("error")
    ),
    attempts: v.number(),
    lastError: v.optional(v.string()),
    runAt: v.number(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_status_runAt", ["status", "runAt"])
    .index("by_source", ["sourceType", "sourceId"]),

  announcements: defineTable({
    message: v.string(),
    type: v.union(
      v.literal("info"),
      v.literal("maintenance"),
      v.literal("training"),
      v.literal("offer"),
      v.literal("outage")
    ),
    link: v.optional(v.string()),
    active: v.boolean(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
    color: v.optional(v.string()),
  }).index("by_active", ["active"]),

  enquiries: defineTable({
    name: v.string(),
    email: v.string(),
    phone: v.string(),
    company: v.optional(v.string()),
    subject: v.optional(v.string()),
    message: v.string(),
    status: v.union(v.literal("new"), v.literal("contacted"), v.literal("closed")),
    createdAt: v.number(),
  }).index("by_status", ["status"]),

  visitors: defineTable({
    orgId: v.id("organizations"),
    visitorName: v.string(),
    phone: v.string(),
    carReg: v.optional(v.string()),
    visitorTo: v.id("users"),
    status: v.union(v.literal("pending"), v.literal("seen"), v.literal("completed")),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  // Hospital / clinic add-on: patient register and consultation (service) log.
  patients: defineTable({
    orgId: v.id("organizations"),
    patientNumber: v.string(),
    fullName: v.string(),
    phone: v.optional(v.string()),
    email: v.optional(v.string()),
    gender: v.optional(v.string()),
    dateOfBirth: v.optional(v.string()),
    // Age captured when the date of birth is unknown. `ageRecordedAt` anchors
    // it so the displayed age keeps increasing over time.
    ageYears: v.optional(v.number()),
    ageRecordedAt: v.optional(v.string()),
    address: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdBy: v.optional(v.id("users")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_name", ["orgId", "fullName"])
    .index("by_org_number", ["orgId", "patientNumber"]),

  patientConsultations: defineTable({
    orgId: v.id("organizations"),
    patientId: v.id("patients"),
    consultationDate: v.string(),
    procedureName: v.string(),
    doctorName: v.optional(v.string()),
    amount: v.number(),
    paymentMethod: v.string(),
    paymentStatus: v.union(v.literal("paid"), v.literal("unpaid")),
    notes: v.optional(v.string()),
    recordedBy: v.optional(v.id("users")),
    // The journal this fee posted to. Editing/deleting reverses and re-posts.
    journalId: v.optional(v.id("journals")),
    createdAt: v.number(),
    updatedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_date", ["orgId", "consultationDate"])
    .index("by_patient", ["patientId"]),

  holidays: defineTable({
    orgId: v.id("organizations"),
    date: v.string(),
    name: v.string(),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  backups: defineTable({
    orgId: v.id("organizations"),
    orgName: v.string(),
    kind: v.union(v.literal("manual"), v.literal("pre_delete"), v.literal("pre_restore")),
    storageId: v.id("_storage"),
    size: v.number(),
    counts: v.any(),
    createdBy: v.id("users"),
    createdAt: v.number(),
  }).index("by_org", ["orgId"]),

  passwordResets: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    codeHash: v.string(),
    expiresAt: v.number(),
    attempts: v.number(),
    usedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_org", ["orgId"]),

  auditLogs: defineTable({
    orgId: v.id("organizations"),
    actorId: v.optional(v.id("users")),
    actorName: v.string(),
    actorRole: v.string(),
    action: v.string(),
    module: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    summary: v.string(),
    metadata: v.optional(v.any()),
    ip: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_module", ["orgId", "module"])
    .index("by_org_action", ["orgId", "action"]),

  // ---------------------------------------------------------------------------
  // CRM (see docs/crm/data-model.md). Every table is org-scoped; the Next API
  // layer enforces module permissions and Convex re-checks tenant membership.
  // ---------------------------------------------------------------------------

  crmCompanies: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    domain: v.optional(v.string()),
    industry: v.optional(v.string()),
    website: v.optional(v.string()),
    phone: v.optional(v.string()),
    address: v.optional(v.string()),
    city: v.optional(v.string()),
    country: v.optional(v.string()),
    notes: v.optional(v.string()),
    ownerId: v.optional(v.id("users")),
    // Link to the authoritative accounting customer, set when promoted.
    accountingContactId: v.optional(v.id("contacts")),
    source: v.optional(v.string()),
    active: v.optional(v.boolean()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_name", ["orgId", "name"])
    .index("by_org_owner", ["orgId", "ownerId"])
    .index("by_org_accounting_contact", ["orgId", "accountingContactId"]),

  crmContacts: defineTable({
    orgId: v.id("organizations"),
    companyId: v.optional(v.id("crmCompanies")),
    name: v.string(),
    title: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    linkedin: v.optional(v.string()),
    notes: v.optional(v.string()),
    ownerId: v.optional(v.id("users")),
    accountingContactId: v.optional(v.id("contacts")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_company", ["orgId", "companyId"])
    .index("by_org_email", ["orgId", "email"]),

  crmPipelines: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    isDefault: v.boolean(),
    active: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_active", ["orgId", "active"]),

  crmStages: defineTable({
    orgId: v.id("organizations"),
    pipelineId: v.id("crmPipelines"),
    name: v.string(),
    order: v.number(),
    probability: v.optional(v.number()),
    isWon: v.boolean(),
    isLost: v.boolean(),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_pipeline", ["pipelineId"])
    .index("by_org_pipeline", ["orgId", "pipelineId"]),

  crmLeads: defineTable({
    orgId: v.id("organizations"),
    companyName: v.optional(v.string()),
    contactName: v.optional(v.string()),
    email: v.optional(v.string()),
    phone: v.optional(v.string()),
    source: v.optional(v.string()),
    status: v.union(
      v.literal("new"),
      v.literal("contacted"),
      v.literal("qualified"),
      v.literal("disqualified"),
      v.literal("converted")
    ),
    ownerId: v.optional(v.id("users")),
    value: v.optional(v.number()),
    notes: v.optional(v.string()),
    aiScore: v.optional(v.number()),
    aiConfidence: v.optional(v.number()),
    aiSummary: v.optional(v.string()),
    aiIntent: v.optional(v.string()),
    aiNextAction: v.optional(v.string()),
    aiModel: v.optional(v.string()),
    aiUpdatedAt: v.optional(v.number()),
    convertedCompanyId: v.optional(v.id("crmCompanies")),
    convertedContactId: v.optional(v.id("crmContacts")),
    convertedDealId: v.optional(v.id("crmDeals")),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_owner", ["orgId", "ownerId"])
    .index("by_org_email", ["orgId", "email"]),

  crmDeals: defineTable({
    orgId: v.id("organizations"),
    pipelineId: v.id("crmPipelines"),
    stageId: v.id("crmStages"),
    companyId: v.optional(v.id("crmCompanies")),
    contactId: v.optional(v.id("crmContacts")),
    leadId: v.optional(v.id("crmLeads")),
    title: v.string(),
    value: v.number(),
    currency: v.string(),
    expectedCloseDate: v.optional(v.string()),
    ownerId: v.optional(v.id("users")),
    status: v.union(v.literal("open"), v.literal("won"), v.literal("lost")),
    lostReason: v.optional(v.string()),
    closedAt: v.optional(v.number()),
    notes: v.optional(v.string()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_pipeline", ["orgId", "pipelineId"])
    .index("by_org_stage", ["orgId", "stageId"])
    .index("by_org_company", ["orgId", "companyId"])
    .index("by_org_owner", ["orgId", "ownerId"])
    .index("by_org_status", ["orgId", "status"]),

  crmActivities: defineTable({
    orgId: v.id("organizations"),
    entityType: v.union(
      v.literal("company"),
      v.literal("contact"),
      v.literal("lead"),
      v.literal("deal"),
      v.literal("quotation")
    ),
    entityId: v.string(),
    type: v.union(
      v.literal("note"),
      v.literal("call"),
      v.literal("email"),
      v.literal("meeting"),
      v.literal("stage_change"),
      v.literal("task"),
      v.literal("quotation")
    ),
    subject: v.optional(v.string()),
    body: v.optional(v.string()),
    occurredAt: v.number(),
    actorId: v.optional(v.id("users")),
    metadata: v.optional(v.any()),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_entity", ["entityType", "entityId"])
    .index("by_org_entity", ["orgId", "entityType", "entityId"])
    .index("by_org_occurred", ["orgId", "occurredAt"]),

  crmTasks: defineTable({
    orgId: v.id("organizations"),
    title: v.string(),
    description: v.optional(v.string()),
    dueAt: v.optional(v.number()),
    status: v.union(v.literal("open"), v.literal("done"), v.literal("cancelled")),
    priority: v.optional(
      v.union(v.literal("low"), v.literal("normal"), v.literal("high"), v.literal("urgent"))
    ),
    assigneeId: v.optional(v.id("users")),
    companyId: v.optional(v.id("crmCompanies")),
    contactId: v.optional(v.id("crmContacts")),
    leadId: v.optional(v.id("crmLeads")),
    dealId: v.optional(v.id("crmDeals")),
    quotationId: v.optional(v.id("crmQuotations")),
    automationKey: v.optional(v.string()),
    completedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_assignee", ["orgId", "assigneeId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_due", ["orgId", "dueAt"])
    .index("by_org_deal", ["orgId", "dealId"])
    .index("by_org_automation", ["orgId", "automationKey"]),

  crmQuotations: defineTable({
    orgId: v.id("organizations"),
    number: v.string(),
    companyId: v.optional(v.id("crmCompanies")),
    contactId: v.optional(v.id("crmContacts")),
    dealId: v.optional(v.id("crmDeals")),
    status: v.union(
      v.literal("draft"),
      v.literal("sent"),
      v.literal("accepted"),
      v.literal("rejected"),
      v.literal("expired"),
      v.literal("converted")
    ),
    issueDate: v.string(),
    validUntil: v.optional(v.string()),
    currency: v.string(),
    notes: v.optional(v.string()),
    terms: v.optional(v.string()),
    subtotal: v.number(),
    taxTotal: v.number(),
    total: v.number(),
    invoiceId: v.optional(v.id("invoices")),
    sentAt: v.optional(v.number()),
    acceptedAt: v.optional(v.number()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_company", ["orgId", "companyId"])
    .index("by_org_deal", ["orgId", "dealId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_number", ["orgId", "number"]),

  crmQuotationItems: defineTable({
    orgId: v.id("organizations"),
    quotationId: v.id("crmQuotations"),
    description: v.string(),
    qty: v.number(),
    unitPrice: v.number(),
    taxRate: v.number(),
    order: v.number(),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_quotation", ["quotationId"]),

  // Email integration (Gmail / Outlook). Tokens are AES-256-GCM ciphertext and
  // must never be returned to callers. Email functions are implemented in Phase 6.
  crmEmailConnections: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    provider: v.union(v.literal("gmail"), v.literal("outlook")),
    email: v.optional(v.string()),
    accessTokenEnc: v.string(),
    refreshTokenEnc: v.optional(v.string()),
    expiresAt: v.number(),
    scope: v.optional(v.string()),
    status: v.union(v.literal("active"), v.literal("error")),
    lastError: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_org", ["orgId"])
    .index("by_user_provider", ["userId", "provider"]),

  crmEmailMessages: defineTable({
    orgId: v.id("organizations"),
    connectionId: v.id("crmEmailConnections"),
    provider: v.union(v.literal("gmail"), v.literal("outlook")),
    providerMessageId: v.string(),
    threadId: v.optional(v.string()),
    internetMessageId: v.optional(v.string()),
    direction: v.union(v.literal("inbound"), v.literal("outbound")),
    from: v.string(),
    to: v.array(v.string()),
    cc: v.optional(v.array(v.string())),
    subject: v.optional(v.string()),
    snippet: v.optional(v.string()),
    receivedAt: v.number(),
    hasAttachments: v.optional(v.boolean()),
    ignored: v.optional(v.boolean()),
    aiReviewedAt: v.optional(v.number()),
    aiDecision: v.optional(
      v.union(v.literal("lead"), v.literal("not_lead"), v.literal("uncertain"), v.literal("error"))
    ),
    aiReason: v.optional(v.string()),
    companyId: v.optional(v.id("crmCompanies")),
    contactId: v.optional(v.id("crmContacts")),
    leadId: v.optional(v.id("crmLeads")),
    dealId: v.optional(v.id("crmDeals")),
    quotationId: v.optional(v.id("crmQuotations")),
    createdAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_connection", ["connectionId"])
    .index("by_org_provider_message", ["orgId", "provider", "providerMessageId"])
    .index("by_org_company", ["orgId", "companyId"])
    .index("by_org_contact", ["orgId", "contactId"])
    .index("by_org_deal", ["orgId", "dealId"]),

  crmEmailSyncState: defineTable({
    orgId: v.id("organizations"),
    connectionId: v.id("crmEmailConnections"),
    provider: v.union(v.literal("gmail"), v.literal("outlook")),
    cursor: v.optional(v.string()),
    lastSyncedAt: v.optional(v.number()),
    status: v.union(v.literal("idle"), v.literal("syncing"), v.literal("error")),
    error: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_connection", ["connectionId"]),

  // In-house team chat. Org-scoped channels and messages.
  chatChannels: defineTable({
    orgId: v.id("organizations"),
    name: v.string(),
    description: v.optional(v.string()),
    isDefault: v.boolean(),
    // "channel" (default) or "dm" (direct conversation between dmUserIds).
    kind: v.optional(v.union(v.literal("channel"), v.literal("dm"))),
    dmUserIds: v.optional(v.array(v.id("users"))),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_name", ["orgId", "name"]),

  chatReads: defineTable({
    orgId: v.id("organizations"),
    userId: v.id("users"),
    channelId: v.id("chatChannels"),
    lastReadAt: v.number(),
  })
    .index("by_org", ["orgId"])
    .index("by_user", ["userId"])
    .index("by_user_channel", ["userId", "channelId"]),

  chatMessages: defineTable({
    orgId: v.id("organizations"),
    channelId: v.id("chatChannels"),
    authorId: v.id("users"),
    body: v.string(),
    mentionIds: v.optional(v.array(v.id("users"))),
    createdAt: v.number(),
    editedAt: v.optional(v.number()),
    deletedAt: v.optional(v.number()),
    deletedBy: v.optional(v.id("users")),
  })
    .index("by_org", ["orgId"])
    .index("by_channel", ["channelId"])
    .index("by_org_channel", ["orgId", "channelId"])
    .index("by_org_channel_created", ["orgId", "channelId", "createdAt"]),

  healthChecks: defineTable({
    status: v.union(v.literal("up"), v.literal("down")),
    source: v.optional(v.string()),
    latencyMs: v.optional(v.number()),
    error: v.optional(v.string()),
    checkedAt: v.number(),
  }).index("by_checkedAt", ["checkedAt"]),
});
