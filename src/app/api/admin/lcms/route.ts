import { NextRequest } from "next/server";
import { requireUser, HttpError } from "@/lib/auth";
import { handle, ok, readJson } from "@/lib/api";
import { cx, secret, api, mapConvexError } from "@/lib/convex";
import { recordAudit } from "@/lib/audit";

/** Platform console: LCMS module subscriptions. */
export async function GET() {
  return handle(async () => {
    const session = await requireUser(["super_admin"]);
    try {
      const [subscriptions, orgs] = await Promise.all([
        cx().query(api.moduleSubscriptions.listAll, {
          secret: secret(),
          superAdminId: session.id as never,
        }),
        cx().query(api.superadmin.listAllOrganizations, {
          secret: secret(),
          superAdminId: session.id as never,
        }),
      ]);
      return ok({ subscriptions, companies: orgs });
    } catch (e) {
      return mapConvexError(e);
    }
  });
}

export async function POST(req: NextRequest) {
  return handle(async () => {
    const session = await requireUser(["super_admin"]);
    const body = await readJson<{
      orgId?: string;
      action?: "set" | "trial" | "paid" | "cancel" | "sync";
      plan?: string;
      status?: "trial" | "active" | "past_due" | "canceled";
      trialEndsAt?: number | null;
      currentPeriodEnd?: number | null;
      seats?: number | null;
      months?: number;
      days?: number;
    }>(req);
    if (!body.orgId) throw new HttpError(400, "orgId is required");
    try {
      let result: unknown;
      let summary: string;
      if (body.action === "sync") {
        result = await cx().mutation(api.moduleSubscriptions.ensureModuleAccess, {
          secret: secret(),
          superAdminId: session.id as never,
          orgId: body.orgId as never,
        });
        summary = "Synchronised LCMS module access";
      } else if (body.action === "trial") {
        result = await cx().mutation(api.moduleSubscriptions.startTrial, {
          secret: secret(),
          superAdminId: session.id as never,
          orgId: body.orgId as never,
          plan: body.plan || "lcms_starter",
          days: body.days,
        });
        summary = "Started LCMS trial";
      } else if (body.action === "paid") {
        result = await cx().mutation(api.moduleSubscriptions.markPaid, {
          secret: secret(),
          superAdminId: session.id as never,
          orgId: body.orgId as never,
          months: body.months,
        });
        summary = "Recorded LCMS payment";
      } else if (body.action === "cancel") {
        result = await cx().mutation(api.moduleSubscriptions.cancel, {
          secret: secret(),
          superAdminId: session.id as never,
          orgId: body.orgId as never,
        });
        summary = "Cancelled LCMS subscription";
      } else {
        if (!body.status) throw new HttpError(400, "status is required");
        result = await cx().mutation(api.moduleSubscriptions.setForOrg, {
          secret: secret(),
          superAdminId: session.id as never,
          orgId: body.orgId as never,
          plan: body.plan || "lcms_starter",
          status: body.status,
          trialEndsAt: body.trialEndsAt,
          currentPeriodEnd: body.currentPeriodEnd,
          seats: body.seats,
        });
        summary = `Set LCMS subscription to ${body.status}`;
      }
      await recordAudit(
        session,
        { action: "lcms.subscription", module: "platform", summary },
        null,
        body.orgId
      );
      return ok(result);
    } catch (e) {
      return mapConvexError(e);
    }
  });
}
