import { loadEnvConfig } from "@next/env";
import { defineConfig, env } from "prisma/config";

// Prisma 7 does not load env files on its own. Use Next.js's loader so the Prisma CLI
// reads the same files as `next dev` (.env.local holds local secrets). Variables already
// set in the environment (e.g. in CI) take precedence and are not overwritten.
loadEnvConfig(process.cwd());

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx scripts/seed.ts",
  },
  datasource: {
    // The Prisma CLI (migrate, studio) needs a direct connection: `migrate deploy` takes a Postgres
    // advisory lock, which can time out through Neon's pooler (docs/04 section 1). The app itself
    // connects through the pooled DATABASE_URL (src/lib/db.ts).
    url: process.env.DATABASE_URL_UNPOOLED ? env("DATABASE_URL_UNPOOLED") : env("DATABASE_URL"),
  },
});
