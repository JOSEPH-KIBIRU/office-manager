import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTestBackend } from "./helpers/convex";

process.env.CONVEX_SERVER_SECRET = "test-secret";
const SECRET = "test-secret";

type Backend = ReturnType<typeof makeTestBackend>;

async function setup() {
  const t: Backend = makeTestBackend();
  const now = Date.now();
  const orgA = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org A", slug: "org-a", active: true, createdAt: now })
  );
  const orgB = await t.run((ctx) =>
    ctx.db.insert("organizations", { name: "Org B", slug: "org-b", active: true, createdAt: now })
  );
  const user = (orgId: any, name: string, email: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        orgId,
        name,
        email,
        passwordHash: "x",
        role: "admin",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      })
    );
  const userA = await user(orgA, "Alice", "alice@a.test");
  const userB = await user(orgB, "Bob", "bob@b.test");
  return { t, orgA, orgB, userA, userB };
}

async function licence(t: Backend, orgId: any, actorId: any, title: string) {
  return t.mutation(api.lcms.createLicence, {
    secret: SECRET,
    orgId,
    actorId,
    title,
    status: "active",
    expiryDate: "2027-12-31",
    riskLikelihood: 3,
    riskImpact: 3,
  });
}

describe("LCMS tenant isolation and core records", () => {
  it("rejects a caller without the server secret", async () => {
    const { t, orgA, userA } = await setup();
    await expect(
      t.query(api.lcms.listLicences, { secret: "wrong", orgId: orgA, actorId: userA })
    ).rejects.toThrow(/Unauthorized/);
  });

  it("lists only the caller's tenant licences", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    await licence(t, orgA, userA, "Health permit A");
    await licence(t, orgB, userB, "Health permit B");
    const a = await t.query(api.lcms.listLicences, { secret: SECRET, orgId: orgA, actorId: userA });
    const b = await t.query(api.lcms.listLicences, { secret: SECRET, orgId: orgB, actorId: userB });
    expect(a.map((r: any) => r.title)).toEqual(["Health permit A"]);
    expect(b.map((r: any) => r.title)).toEqual(["Health permit B"]);
    expect(a[0].riskBand).toBe("amber");
  });

  it("cannot update or delete another tenant's licence", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const b = await licence(t, orgB, userB, "Secret B");
    await expect(
      t.mutation(api.lcms.updateLicence, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        id: b,
        title: "Hijacked",
      })
    ).rejects.toThrow(/not found/i);
    await expect(
      t.mutation(api.lcms.deleteLicence, { secret: SECRET, orgId: orgA, actorId: userA, id: b })
    ).rejects.toThrow(/not found/i);
  });

  it("assesses risk and exposes the overview counts", async () => {
    const { t, orgA, userA } = await setup();
    const id = await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Annual fire inspection",
      frequency: "annual",
      status: "not_assessed",
      dueDate: "2027-01-15",
    });
    await t.mutation(api.lcms.assessRisk, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id,
      likelihood: 4,
      impact: 4,
    });
    const rows = await t.query(api.lcms.listComplianceItems, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(rows[0].band).toBe("red");
    const summary = await t.query(api.lcms.overview, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(summary.risks.red).toBe(1);
  });

  it("manages an independent LCMS module subscription", async () => {
    const { t, orgA, userA } = await setup();
    const platform = await t.run((ctx) =>
      ctx.db.insert("organizations", { name: "Platform", slug: "__platform", active: true, createdAt: Date.now() })
    );
    const superAdmin = await t.run((ctx) =>
      ctx.db.insert("users", {
        orgId: platform,
        name: "Owner",
        email: "owner@platform.test",
        passwordHash: "x",
        role: "super_admin",
        platformRole: "platform_owner",
        leaveBalance: 0,
        mustChangePassword: false,
        active: true,
        createdAt: Date.now(),
      })
    );
    await expect(
      t.mutation(api.moduleSubscriptions.setForOrg, {
        secret: SECRET,
        superAdminId: userA,
        orgId: orgA,
        plan: "lcms_starter",
        status: "active",
      })
    ).rejects.toThrow(/access required/i);

    await t.mutation(api.moduleSubscriptions.setForOrg, {
      secret: SECRET,
      superAdminId: superAdmin,
      orgId: orgA,
      plan: "lcms_starter",
      status: "active",
    });
    const sub = await t.query(api.moduleSubscriptions.getForOrg, {
      secret: SECRET,
      orgId: orgA,
    });
    expect(sub?.status).toBe("active");
    const all = await t.query(api.moduleSubscriptions.listAll, {
      secret: SECRET,
      superAdminId: superAdmin,
    });
    expect(all.map((s: any) => s.orgId)).toContain(orgA);
    const enabled = await t.run((ctx) => ctx.db.get(orgA));
    expect(enabled?.enabledModules).toContain("lcms");
    expect(enabled?.enabledModules).toContain("dashboard");
    const repaired = await t.mutation(api.moduleSubscriptions.ensureModuleAccess, {
      secret: SECRET,
      superAdminId: superAdmin,
      orgId: orgA,
    });
    expect(repaired.enabledModules).toContain("lcms");
    await t.mutation(api.moduleSubscriptions.cancel, {
      secret: SECRET,
      superAdminId: superAdmin,
      orgId: orgA,
    });
    const canceled = await t.query(api.moduleSubscriptions.getForOrg, {
      secret: SECRET,
      orgId: orgA,
    });
    expect(canceled?.status).toBe("canceled");
  });

  it("hides restricted document metadata from non-owners", async () => {
    const { t, orgA, userA } = await setup();
    const owner = await t.run((ctx) =>
      ctx.db.insert("users", {
        orgId: orgA,
        name: "Owner",
        email: "owner@a.test",
        passwordHash: "x",
        role: "employee",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: Date.now(),
      })
    );
    const other = await t.run((ctx) =>
      ctx.db.insert("users", {
        orgId: orgA,
        name: "Other",
        email: "other@a.test",
        passwordHash: "x",
        role: "employee",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: Date.now(),
      })
    );
    const person = await t.mutation(api.lcms.createPerson, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Document owner",
      userId: owner,
    });
    const doc = await t.mutation(api.lcms.createDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Restricted evidence",
      type: "evidence",
      visibility: "restricted",
      ownerPersonId: person,
    });
    const asOwner = await t.query(api.lcms.listDocuments, {
      secret: SECRET,
      orgId: orgA,
      actorId: owner,
    });
    const asOther = await t.query(api.lcms.listDocuments, {
      secret: SECRET,
      orgId: orgA,
      actorId: other,
    });
    expect(asOwner.map((d: any) => d._id)).toContain(doc);
    expect(asOther.map((d: any) => d._id)).not.toContain(doc);
    const detail = await t.query(api.lcms.getDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: other,
      id: doc,
    });
    expect(detail).toBeNull();
  });

  it("links evidence, assigns responsibility and records history", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const obligation = await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Submit annual returns",
      obligationCode: "OBL-001",
      legalSource: "Companies Act",
      jurisdiction: "Kenya",
      regulator: "Registrar of Companies",
      frequency: "annual",
      status: "not_assessed",
    });
    const doc = await t.mutation(api.lcms.createDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Annual return evidence",
      type: "evidence",
      visibility: "org",
    });
    const link = await t.mutation(api.lcmsEvidence.createEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      documentId: doc,
      entityType: "obligation",
      entityId: obligation,
      evidenceType: "Filing receipt",
    });
    await t.mutation(api.lcmsEvidence.updateEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: link,
      status: "accepted",
    });
    const evidence = await t.query(api.lcmsEvidence.listEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      entityType: "obligation",
      entityId: obligation,
    });
    expect(evidence[0].status).toBe("accepted");

    const person = await t.mutation(api.lcms.createPerson, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Compliance Lead",
    });
    const assigned = await t.mutation(api.lcmsResponsibilities.assignResponsibility, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      entityType: "obligation",
      entityId: obligation,
      personId: person,
      role: "owner",
    });
    const responsibilities = await t.query(api.lcmsResponsibilities.listResponsibilities, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      entityType: "obligation",
      entityId: obligation,
    });
    expect(responsibilities[0].personName).toBe("Compliance Lead");
    await t.mutation(api.lcmsResponsibilities.removeResponsibility, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: assigned,
    });

    const history = await t.query(api.lcmsHistory.listHistory, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      entityType: "obligation",
      entityId: obligation,
    });
    expect(history.some((h: any) => h.action === "evidence.linked")).toBe(true);
    expect(history.some((h: any) => h.action === "responsibility.assigned")).toBe(true);

    const foreignDoc = await t.mutation(api.lcms.createDocument, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
      title: "Foreign evidence",
      type: "evidence",
      visibility: "org",
    });
    await expect(
      t.mutation(api.lcmsEvidence.createEvidence, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        documentId: foreignDoc,
        entityType: "obligation",
        entityId: obligation,
      })
    ).rejects.toThrow(/not found/i);

    const licenceId = await licence(t, orgA, userA, "Type confusion licence");
    await expect(
      t.mutation(api.lcmsEvidence.createEvidence, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        documentId: doc,
        entityType: "obligation",
        entityId: licenceId,
      })
    ).rejects.toThrow(/not found/i);

    const foreignPerson = await t.mutation(api.lcms.createPerson, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
      name: "Foreign owner",
    });
    await expect(
      t.mutation(api.lcmsResponsibilities.assignResponsibility, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        entityType: "obligation",
        entityId: obligation,
        personId: foreignPerson,
        role: "owner",
      })
    ).rejects.toThrow(/not found/i);
  });

  it("hides restricted documents from evidence for non-admin users", async () => {
    const { t, orgA, userA } = await setup();
    const now = Date.now();
    const staff = await t.run((ctx) =>
      ctx.db.insert("users", {
        orgId: orgA,
        name: "Staff member",
        email: "staff@a.test",
        passwordHash: "x",
        role: "employee",
        leaveBalance: 21,
        mustChangePassword: false,
        active: true,
        createdAt: now,
      })
    );
    const obligation = await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Restricted evidence obligation",
      frequency: "annual",
      status: "not_assessed",
    });
    const restricted = await t.mutation(api.lcms.createDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Restricted board paper",
      type: "evidence",
      visibility: "restricted",
    });

    await expect(
      t.mutation(api.lcmsEvidence.createEvidence, {
        secret: SECRET,
        orgId: orgA,
        actorId: staff,
        documentId: restricted,
        entityType: "obligation",
        entityId: obligation,
      })
    ).rejects.toThrow(/not found/i);

    await t.mutation(api.lcmsEvidence.createEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      documentId: restricted,
      entityType: "obligation",
      entityId: obligation,
    });
    const staffRows = await t.query(api.lcmsEvidence.listEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: staff,
      entityType: "obligation",
      entityId: obligation,
    });
    expect(staffRows).toEqual([]);
    const adminRows = await t.query(api.lcmsEvidence.listEvidence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      entityType: "obligation",
      entityId: obligation,
    });
    expect(adminRows).toHaveLength(1);
  });

  it("stores document versions and rejects a foreign file key", async () => {
    const { t, orgA, orgB, userA } = await setup();
    const doc = await t.mutation(api.lcms.createDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Fire certificate",
      type: "evidence",
      visibility: "org",
    });
    const version = await t.mutation(api.lcms.addDocumentVersion, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: doc,
      changeNote: "Initial",
    });
    const fileKey = "ut_lcms_key_1";
    await t.run((ctx) =>
      ctx.db.insert("storedFiles", {
        orgId: orgA,
        key: fileKey,
        name: "fire.pdf",
        kind: "lcms",
        scanStatus: "clean",
        createdAt: Date.now(),
      })
    );
    await t.mutation(api.lcms.addDocumentFile, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      documentId: doc,
      versionId: version,
      fileKey,
      fileName: "fire.pdf",
    });
    const detail = await t.query(api.lcms.getDocument, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      id: doc,
    });
    expect(detail?.versions[0].files[0].fileKey).toBe(fileKey);

    await t.run((ctx) =>
      ctx.db.insert("storedFiles", {
        orgId: orgB,
        key: "ut_foreign_key",
        name: "foreign.pdf",
        kind: "lcms",
        scanStatus: "clean",
        createdAt: Date.now(),
      })
    );
    await expect(
      t.mutation(api.lcms.addDocumentFile, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        documentId: doc,
        versionId: version,
        fileKey: "ut_foreign_key",
        fileName: "foreign.pdf",
      })
    ).rejects.toThrow(/not an LCMS upload/i);
  });
});
