import "server-only";
import type { AccessDecision } from "@/server/domain/access";
import { checkAdmin, checkAffiliate, checkMerchant, checkUser } from "@/server/auth/session";

/**
 * Access checks for route handlers (US-04). Same rules as the page guards, but an API caller gets
 * a JSON status instead of a redirect: 401 with no valid session, 403 with the wrong role or profile.
 *
 *   const access = await apiRequireAdmin();
 *   if (!access.ok) return access.response;
 */
export type ApiAccess<T> = { ok: true; value: T } | { ok: false; response: Response };

export function deniedResponse(decision: Exclude<AccessDecision, "allow">): Response {
  return decision === "login"
    ? Response.json({ error: "Not logged in." }, { status: 401 })
    : Response.json({ error: "Not allowed." }, { status: 403 });
}

function result<T>(decision: AccessDecision, value: T | null): ApiAccess<T> {
  if (decision === "allow" && value) return { ok: true, value };
  return { ok: false, response: deniedResponse(decision === "allow" ? "login" : decision) };
}

export async function apiRequireUser() {
  const { user, decision } = await checkUser();
  return result(decision, user);
}

export async function apiRequireAdmin() {
  const { user, decision } = await checkAdmin();
  return result(decision, user);
}

export async function apiRequireMerchant() {
  const { user, merchant, decision } = await checkMerchant();
  return result(decision, user && merchant ? { user, merchant } : null);
}

export async function apiRequireAffiliate() {
  const { user, affiliate, decision } = await checkAffiliate();
  return result(decision, user && affiliate ? { user, affiliate } : null);
}
