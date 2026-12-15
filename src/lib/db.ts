import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { withVerifiedSsl } from "./db-url";

/**
 * One Prisma client per server instance (reused across hot reloads in development).
 * DATABASE_URL points at the Neon database.
 */
const globalForPrisma = globalThis as unknown as { __jcbPrisma?: PrismaClient };

function createClient() {
  const adapter = new PrismaPg({ connectionString: withVerifiedSsl(process.env.DATABASE_URL), max: 5 });
  return new PrismaClient({ adapter });
}

export const prisma = globalForPrisma.__jcbPrisma ?? createClient();
if (process.env.NODE_ENV !== "production") globalForPrisma.__jcbPrisma = prisma;

export type { Affiliate, Role, Product, AffiliateStatus, OrderStatus } from "@/generated/prisma/client";
