import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/lib/db";
import { fullName, namesFromEmail } from "@/server/domain/names";
import { PASSWORD_MAX, PASSWORD_MIN } from "@/lib/validation/auth";

// BETTER_AUTH_URL is set only for Production and Development. Vercel Preview deployments fall back
// to the branch URL, and both Vercel-provided hosts are trusted so sign-in works on either one.
const { BETTER_AUTH_URL, VERCEL_URL, VERCEL_BRANCH_URL } = process.env;

const baseURL = BETTER_AUTH_URL || (VERCEL_BRANCH_URL ? `https://${VERCEL_BRANCH_URL}` : undefined);

const trustedOrigins = [VERCEL_URL, VERCEL_BRANCH_URL]
  .filter((host): host is string => Boolean(host))
  .map((host) => `https://${host}`);

export const auth = betterAuth({
  baseURL,
  trustedOrigins,
  // The login form signs in through loginAction, which adds the brute-force lock (US-02).
  // Closing the HTTP route stops anyone from skipping that lock with a direct POST.
  // Server-side auth.api.signInEmail calls are not affected.
  // /update-user is closed too: it would let a user set any URL as their picture (US-03b) or a name
  // that skips the profile checks (US-03). Names and pictures change only through server actions.
  disabledPaths: ["/sign-in/email", "/update-user"],
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: PASSWORD_MIN, // FR-AUTH-07
    maxPasswordLength: PASSWORD_MAX,
    requireEmailVerification: false, // no email provider in v1.0
  },
  user: {
    additionalFields: {
      // input: false = users can never set these themselves, not even by calling the API directly.
      // Prisma enum Role. Every new account is a CUSTOMER (FR-AUTH-05).
      role: { type: "string", required: false, defaultValue: "CUSTOMER", input: false },
      // Filled by the user.create hook below. required: false so Better Auth does not ask for them.
      firstName: { type: "string", required: false, input: false },
      lastName: { type: "string", required: false, input: false },
    },
  },
  databaseHooks: {
    user: {
      create: {
        // FR-AUTH-02: names come from the email on the server, for every sign-up path
        // (register form or a direct POST to /api/auth/sign-up/email).
        before: async (user) => {
          const names = namesFromEmail(user.email);
          // image: null — the sign-up API accepts any string here; pictures are set only by
          // uploadAvatarAction (US-03b).
          return { data: { ...user, ...names, name: fullName(names), image: null } };
        },
      },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14, // 14 days
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  advanced: {
    cookiePrefix: "jcb",
    // IDs are UUID v7 (docs/04-system-design.md 3.1). "uuid" makes Better Auth leave the id to the
    // database layer on Postgres, so Prisma's @default(uuid(7)) generates it.
    database: { generateId: "uuid" },
  },
  plugins: [nextCookies()], // keep last: lets Server Actions set auth cookies
});

export type Session = typeof auth.$Infer.Session;
