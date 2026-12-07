import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";

// Load .env for CLI commands (Next.js loads it on its own at runtime).
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
