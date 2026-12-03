import { describe, expect, it } from "vitest";
import { api } from "../convex/_generated/api";
import { makeTestBackend } from "./helpers/convex";

process.env.CONVEX_SERVER_SECRET = "test-secret";
const SECRET = "test-secret";
const DAY = 24 * 60 * 60 * 1000;

function iso(offsetDays: number) {
  return new Date(Date.now() + offsetDays * DAY).toISOString().slice(0, 10);
}

async function setup() {
  const t = makeTestBackend();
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
  const userA = await user(orgA, "Alice", "alice@command.test");
  const userB = await user(orgB, "Bob", "bob@command.test");
  return { t, orgA, orgB, userA, userB };
}

describe("LCMS command centre and reports", () => {
  it("aggregates filtered compliance data for one tenant only", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const dept = await t.mutation(api.lcms.createDepartment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Finance",
    });
    const person = await t.mutation(api.lcms.createPerson, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Compliance Lead",
      departmentId: dept,
    });
    const redObligation = await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "File annual returns",
      obligationCode: "OBL-001",
      departmentId: dept,
      ownerPersonId: person,
      frequency: "annual",
      dueDate: iso(-2),
      status: "non_compliant",
      likelihood: 5,
      impact: 5,
    });
    await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Maintain insurance cover",
      departmentId: dept,
      frequency: "annual",
      dueDate: iso(10),
      status: "compliant",
      likelihood: 1,
      impact: 1,
    });
    await t.mutation(api.lcms.createLicence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Expired trading licence",
      departmentId: dept,
      ownerPersonId: person,
      expiryDate: iso(-1),
      status: "expired",
      riskLikelihood: 4,
      riskImpact: 4,
    });
    await t.mutation(api.lcms.createLicence, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      title: "Renewal due licence",
      departmentId: dept,
      ownerPersonId: person,
      expiryDate: iso(5),
      status: "active",
    });
    await t.mutation(api.lcms.createAction, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      obligationId: redObligation,
      title: "Submit overdue return",
      ownerPersonId: person,
      priority: "urgent",
      dueDate: iso(-3),
      status: "open",
    });
    // Another tenant must never appear in the aggregate.
    await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
      requirement: "Org B obligation",
      frequency: "annual",
      status: "non_compliant",
      likelihood: 5,
      impact: 5,
    });

    const data = await t.query(api.lcmsCommandCentre.commandCentre, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
    });
    expect(data.kpis.obligations.total).toBe(2);
    expect(data.kpis.obligations.nonCompliant).toBe(1);
    expect(data.kpis.obligations.overdue).toBe(1);
    expect(data.kpis.licences.total).toBe(2);
    expect(data.kpis.licences.expired).toBe(1);
    expect(data.kpis.licences.expiring).toBe(1);
    expect(data.kpis.actions.open).toBe(1);
    expect(data.kpis.actions.overdue).toBe(1);
    expect(data.risk.red).toBe(1);
    expect(data.trend).toHaveLength(6);
    expect(data.departments.some((d) => d.name === "Finance")).toBe(true);
    expect(data.attention.some((item) => item.type === "Licence" && item.reason === "Licence expired")).toBe(true);
    expect(data.attention.some((item) => item.type === "Obligation" && item.reason === "Marked non-compliant")).toBe(true);
    expect(data.attention.some((item) => item.type === "Action" && item.reason === "Action overdue")).toBe(true);

    const redOnly = await t.query(api.lcmsCommandCentre.commandCentre, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      band: "red",
    });
    expect(redOnly.kpis.obligations.total).toBe(1);
    expect(redOnly.kpis.obligations.nonCompliant).toBe(1);

    const filtered = await t.query(api.lcmsCommandCentre.commandCentre, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      departmentId: dept,
      obligationStatus: "compliant",
    });
    expect(filtered.kpis.obligations.total).toBe(1);
    expect(filtered.kpis.obligations.compliant).toBe(1);

    await expect(
      t.query(api.lcmsCommandCentre.commandCentre, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        departmentId: (await t.run((ctx) =>
          ctx.db.insert("departments", {
            orgId: orgB,
            name: "Foreign department",
            createdAt: Date.now(),
          })
        )) as never,
      })
    ).rejects.toThrow(/not found/i);
  });

  it("exports a filtered register without leaking another tenant", async () => {
    const { t, orgA, orgB, userA, userB } = await setup();
    const dept = await t.mutation(api.lcms.createDepartment, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      name: "Operations",
    });
    await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Workplace safety inspection",
      obligationCode: "SAFE-1",
      legalSource: "Occupational Safety Act",
      departmentId: dept,
      frequency: "quarterly",
      dueDate: iso(20),
      status: "at_risk",
      likelihood: 3,
      impact: 3,
    });
    await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      requirement: "Pay statutory deductions",
      obligationCode: "TAX-1",
      frequency: "monthly",
      dueDate: iso(3),
      status: "compliant",
      likelihood: 1,
      impact: 1,
    });
    await t.mutation(api.lcms.createComplianceItem, {
      secret: SECRET,
      orgId: orgB,
      actorId: userB,
      requirement: "Foreign obligation",
      obligationCode: "B-1",
      frequency: "annual",
      status: "non_compliant",
      likelihood: 5,
      impact: 5,
    });

    const all = await t.query(api.lcmsReports.register, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      report: "obligations",
    });
    expect(all.total).toBe(2);
    expect(all.rows.map((row) => row[0])).toEqual(["TAX-1", "SAFE-1"]);
    expect(all.rows.some((row) => row[0] === "B-1")).toBe(false);

    const filtered = await t.query(api.lcmsReports.register, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      report: "obligations",
      departmentId: dept,
      band: "amber",
    });
    expect(filtered.total).toBe(1);
    expect(filtered.rows[0][0]).toBe("SAFE-1");

    const searched = await t.query(api.lcmsReports.register, {
      secret: SECRET,
      orgId: orgA,
      actorId: userA,
      report: "obligations",
      search: "statutory",
    });
    expect(searched.total).toBe(1);
    expect(searched.rows[0][0]).toBe("TAX-1");

    await expect(
      t.query(api.lcmsReports.register, {
        secret: SECRET,
        orgId: orgA,
        actorId: userA,
        report: "not-a-report",
      })
    ).rejects.toThrow(/unknown report/i);
  });
});
