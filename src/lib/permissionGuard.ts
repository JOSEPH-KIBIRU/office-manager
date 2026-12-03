import "server-only";
import { getSession, HttpError } from "./auth";
import { getValidatedSessionUser } from "./sessionValidation";
import { subscriptionBlocked } from "./subscription";
import type { SessionPayload } from "./types";
import { cx, secret, api } from "./convex";
import {
  resolveRolePermissions,
  CORE_MODULE_KEYS,
  LCMS_MODULE_KEYS,
  ORG_ROLES,
  type OrgRole,
} from "./permissions";

type Access = { enabled: string[] | null; granted: string[] | null };

const BUILTIN_ROLES = new Set<string>([...ORG_ROLES, "super_admin"]);

/** Resolve the platform cap + configured grants for a role in one round-trip. */
async function resolveAccess(orgId: string, role: string): Promise<Access> {
  return (await cx().query(api.permissions.resolveAccess, {
    secret: secret(),
    orgId: orgId as never,
    role,
  })) as Access;
}

/** Intersect a base module list with the platform cap (null = unrestricted). */
function capByEnabled(base: string[], enabled: string[] | null): string[] {
  if (!enabled) return base;
  return base.filter((m) => enabled.includes(m));
}

/**
 * Effective grants for display (sidebar, config page): the role's defaults (or
 * saved grants) intersected with the platform feature cap.
 */
async function hasUsableLcmsSubscription(orgId: string): Promise<boolean> {
  try {
    const sub = (await cx().query(api.moduleSubscriptions.getForOrg, {
      secret: secret(),
      orgId: orgId as never,
    })) as {
      status: string;
      trialEndsAt?: number | null;
      currentPeriodEnd?: number | null;
    } | null;
    if (!sub) return false;
    if (sub.status === "canceled" || sub.status === "past_due") return false;
    if (sub.status === "trial" && sub.trialEndsAt != null && sub.trialEndsAt <= Date.now()) {
      return false;
    }
    if (
      sub.status !== "trial" &&
      sub.currentPeriodEnd != null &&
      sub.currentPeriodEnd <= Date.now()
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export async function getEffectivePermissions(orgId: string, role: string): Promise<string[]> {
  const { enabled, granted } = await resolveAccess(orgId, role);
  // A missing cap means "all pre-LCMS modules". An active LCMS subscription is
  // itself an opt-in for legacy tenants that predate the module keys; an
  // explicit cap remains authoritative and can exclude LCMS.
  let cap: string[] = enabled ?? CORE_MODULE_KEYS;
  if (enabled === null && (await hasUsableLcmsSubscription(orgId))) {
    cap = [...CORE_MODULE_KEYS, ...LCMS_MODULE_KEYS];
  }
  if (role === "admin") return [...cap];
  const base = granted ?? resolveRolePermissions(role as OrgRole, {});
  return capByEnabled(base, cap);
}

/**
 * Module-level access guard.
 *
 * Rules:
 *   - the module must be within the platform cap (applies to every role,
 *     including admin — a disabled module is fully masked);
 *   - an admin (Director) always has full access;
 *   - a company-defined (custom) role is allowed only when the module is granted;
 *   - a built-in role that has saved permissions is governed by those grants
 *     (they may extend *or* restrict beyond the default role list);
 *   - a built-in role with no saved permissions keeps the legacy coarse role gate
 *     (`fallbackRoles`).
 */
export async function requirePermission(
  module: string,
  fallbackRoles: string[]
): Promise<SessionPayload> {
  const session = await getSession();
  if (!session || !session.orgId) throw new HttpError(401, "Not authenticated");

  // Re-validate against the database so deactivated users and sessions
  // invalidated by a password/role change are rejected even if the JWT is valid.
  const user = await getValidatedSessionUser(session);
  if (!user) throw new HttpError(401, "Your session is no longer valid. Please sign in again.");
  if (
    !session.impersonating &&
    user.role !== "super_admin" &&
    subscriptionBlocked(user.subscription)
  ) {
    throw new HttpError(402, "Your company's subscription is inactive. Please contact your provider.");
  }
  const role = user.role;
  const live: SessionPayload = {
    ...session,
    role,
    name: user.name,
    email: user.email,
    sessionVersion: user.sessionVersion,
  };

  if (role === "super_admin") return live;

  const { enabled, granted } = await resolveAccess(session.orgId, role);
  const isCustom = !BUILTIN_ROLES.has(role);
  const cap = enabled ?? CORE_MODULE_KEYS;

  // Platform cap — the hard ceiling for every role, admin included.
  if (!cap.includes(module)) {
    throw new HttpError(403, "This module is not available on your plan");
  }
  if (role === "admin") return live;

  // Custom roles and configured built-in roles are grant-driven.
  if (isCustom || Array.isArray(granted)) {
    if (!Array.isArray(granted) || !granted.includes(module)) {
      throw new HttpError(403, "You do not have permission to access this module");
    }
    return live;
  }

  // Unconfigured built-in role — legacy coarse role gate.
  if (!fallbackRoles.includes(role)) {
    throw new HttpError(403, "You do not have permission to perform this action");
  }
  return live;
}
