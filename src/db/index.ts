import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

/**
 * One Postgres pool per server instance (reused across hot reloads in development).
 * DATABASE_URL points at the Neon database.
 */
const globalForDb = globalThis as unknown as { __jcbPool?: Pool };

const pool =
  globalForDb.__jcbPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 5,
  });
if (process.env.NODE_ENV !== "production") globalForDb.__jcbPool = pool;

export const db = drizzle(pool, { schema });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
