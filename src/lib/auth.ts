import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { prisma } from "@/db";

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
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      // "customer" | "admin". input: false = users can never set this themselves.
      role: { type: "string", required: false, defaultValue: "customer", input: false },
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
