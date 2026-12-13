import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma, type Role } from "@/lib/db";
import { isOwnAvatarUrl } from "@/lib/avatar";
import { loginUrl, safeNextPath } from "@/lib/validation/redirect";
import { accessDecision, REQUEST_PATH_HEADER, type AccessDecision } from "@/server/domain/access";

export type User = {
  id: string;
  email: string;
  name: string;
  firstName: string;
  lastName: string | null;
  role: Role;
  /** Profile picture URL (US-03b), or null to show initials. */
  image: string | null;
};

type SessionUser = typeof auth.$Infer.Session.user;

function toUser({ id, email, name, firstName, lastName, role, image }: SessionUser): User {
  return {
    id,
    email,
    name,
    firstName: firstName ?? name,
    lastName: lastName ?? null,
    role: role === "ADMIN" ? "ADMIN" : "CUSTOMER",
    // Only a picture this app stored for this user is shown.
    image: isOwnAvatarUrl(image, id) ? image : null,
  };
}

/**
 * The signed-in user (via Better Auth), or null. Memoised per request.
 * May use the 5-minute session cookie cache: fine for display (header, menus), NOT for access checks.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const session = await auth.api.getSession({ headers: await headers() });
  return session ? toUser(session.user) : null;
});

/**
 * Same as getCurrentUser, but always reads the session and user from the database, so a logout
 * elsewhere or a role change applies at once. Every access check (require* below, src/server/auth/api.ts)
 * uses this one.
 */
export const getVerifiedUser = cache(async (): Promise<User | null> => {
  const session = await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  return session ? toUser(session.user) : null;
});

const getMerchantProfile = cache((userId: string) =>
  prisma.merchantProfile.findUnique({
    where: { userId },
    select: { id: true, storeName: true, slug: true, status: true },
  }),
);

const getAffiliateProfile = cache((userId: string) =>
  prisma.affiliateProfile.findUnique({
    where: { userId },
    select: { id: true, code: true, status: true },
  }),
);

export type MerchantProfileRef = NonNullable<Awaited<ReturnType<typeof getMerchantProfile>>>;
export type AffiliateProfileRef = NonNullable<Awaited<ReturnType<typeof getAffiliateProfile>>>;

// ---------------------------------------------------------------- access checks (no redirects)

export async function checkUser() {
  const user = await getVerifiedUser();
  return { user, decision: accessDecision("account", user) };
}

export async function checkAdmin() {
  const user = await getVerifiedUser();
  return { user, decision: accessDecision("admin", user) };
}

export async function checkMerchant() {
  const user = await getVerifiedUser();
  const merchant = user ? await getMerchantProfile(user.id) : null;
  return { user, merchant, decision: accessDecision("merchant", user, merchant?.status ?? null) };
}

export async function checkAffiliate() {
  const user = await getVerifiedUser();
  const affiliate = user ? await getAffiliateProfile(user.id) : null;
  return { user, affiliate, decision: accessDecision("affiliate", user, affiliate?.status ?? null) };
}

// ---------------------------------------------------------------- page and server action guards
// Call one at the start of every protected page and every server action (NFR-SEC-02). src/proxy.ts
// only filters out visitors with no session cookie; it never checks the role or profile.

/** The path the visitor asked for, from the proxy header. Falls back to "/". */
async function requestedPath(): Promise<string> {
  return safeNextPath((await headers()).get(REQUEST_PATH_HEADER));
}

async function deny(decision: Exclude<AccessDecision, "allow">, next?: string): Promise<never> {
  switch (decision) {
    case "login":
      redirect(loginUrl(next ?? (await requestedPath())));
    case "home":
      redirect("/");
    case "account":
      redirect("/account");
  }
}

/**
 * Any logged-in user. `next` is where to return after login; it defaults to the requested page.
 * In a server action, pass the page the form lives on.
 */
export async function requireUser(next?: string): Promise<User> {
  const { user, decision } = await checkUser();
  if (decision !== "allow" || !user) return deny(decision === "allow" ? "login" : decision, next);
  return user;
}

/** `ADMIN` only. Others go home. */
export async function requireAdmin(next?: string): Promise<User> {
  const { user, decision } = await checkAdmin();
  if (decision !== "allow" || !user) return deny(decision === "allow" ? "login" : decision, next);
  return user;
}

/** A user with an APPROVED merchant profile. Others go to /account. */
export async function requireMerchant(next?: string): Promise<{ user: User; merchant: MerchantProfileRef }> {
  const { user, merchant, decision } = await checkMerchant();
  if (decision !== "allow" || !user || !merchant) return deny(decision === "allow" ? "login" : decision, next);
  return { user, merchant };
}

/** A user with an APPROVED affiliate profile. Others go to /account. */
export async function requireAffiliate(next?: string): Promise<{ user: User; affiliate: AffiliateProfileRef }> {
  const { user, affiliate, decision } = await checkAffiliate();
  if (decision !== "allow" || !user || !affiliate) return deny(decision === "allow" ? "login" : decision, next);
  return { user, affiliate };
}
