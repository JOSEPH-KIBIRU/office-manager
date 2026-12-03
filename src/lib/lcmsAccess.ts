import "server-only";
import { requireAuthenticatedUser, HttpError } from "@/lib/auth";
import { getEffectivePermissions } from "@/lib/permissionGuard";
import { cx, secret, api } from "@/lib/convex";
import type { SessionPayload } from "@/lib/types";

export interface LcmsSubscription {
  module: string;
  plan: string;
  status: "trial" | "active" | "past_due" | "canceled";
  trialEndsAt: number | null;
  currentPeriodEnd: number | null;
  pastDueSince: number | null;
  cancelAtPeriodEnd: boolean;
  seats: number | null;
}

export interface LcmsAccess {
  session: SessionPayload;
  modules: string[];
  subscription: LcmsSubscription;
}

/** Whether an LCMS module subscription is currently usable. */
export function lcmsSubscriptionUsable(
  sub: LcmsSubscription | null | undefined,
  now = Date.now()
): sub is LcmsSubscription {
  if (!sub) return false;
  if (sub.status === "canceled" || sub.status === "past_due") return false;
  if (sub.status === "trial" && sub.trialEndsAt != null && sub.trialEndsAt <= now) return false;
  if (sub.currentPeriodEnd != null && sub.currentPeriodEnd <= now && sub.status !== "trial") {
    return false;
  }
  return true;
}

/**
 * Resolve the signed-in user's LCMS access without applying the core Office
 * Manager subscription block. LCMS has its own module subscription.
 */
export async function getLcmsAccess(): Promise<LcmsAccess | null> {
  try {
    const session = await requireAuthenticatedUser();
    if (session.role === "super_admin" && !session.impersonating) return null;
    const sub = (await cx().query(api.moduleSubscriptions.getForOrg, {
      secret: secret(),
      orgId: session.orgId as never,
    })) as LcmsSubscription | null;
    if (!lcmsSubscriptionUsable(sub)) return null;
    const modules = await getEffectivePermissions(session.orgId, session.role);
    if (!modules.includes("lcms")) return null;
    return { session, modules, subscription: sub };
  } catch {
    return null;
  }
}

/**
 * API guard for LCMS operations. It checks authentication, the LCMS module
 * subscription, the platform capability cap and role grants. It deliberately
 * does not use the core `requireUser` subscription block.
 */
export async function requireLcmsPermission(moduleKey: string): Promise<SessionPayload> {
  const access = await getLcmsAccess();
  if (!access) {
    throw new HttpError(402, "LCMS is not enabled for this company. Please contact your provider.");
  }
  if (!access.modules.includes(moduleKey)) {
    throw new HttpError(403, "You do not have permission to access this LCMS area.");
  }
  return access.session;
}
