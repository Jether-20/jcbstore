/**
 * Seeds the demo store from docs/seed-data.md (US-09): settings, 7 categories, 6 merchants with
 * their owner accounts (5 approved, Lola Nena's Kakanin pending) and 45 products with images from
 * public/images/products. Safe to run twice: it only creates what is missing.
 *
 * No admin, customer or affiliate accounts are seeded: promote your own account with
 * `npm run admin:promote`. All merchant owners use the password in SEED_DEMO_PASSWORD.
 *
 *   npm run db:seed                  development (.env.local)
 *   npm run db:seed:production       production: stronger password, asks you to confirm the host
 */
import { createInterface } from "node:readline/promises";
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

const production = process.argv.includes("--production");

function demoPassword(): string {
  const password = process.env.SEED_DEMO_PASSWORD ?? "";
  const min = production ? 16 : 8;
  if (password.length < min) {
    throw new Error(`Set SEED_DEMO_PASSWORD (at least ${min} characters${production ? " in production" : ""}).`);
  }
  return password;
}

/** The host the seed writes to, typed back by the person running it. */
async function confirmHost(host: string) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const answer = await rl.question(`This writes demo merchants and products to ${host}.\nType the host to go on: `);
    if (answer.trim() !== host) throw new Error("The host did not match. Nothing was changed.");
  } finally {
    rl.close();
  }
}

async function main() {
  const password = demoPassword();
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unknown").hostname;
  if (production) await confirmHost(host);

  // Imported after the env files are loaded: the clients read DATABASE_URL when they are created.
  const { prisma } = await import("@/lib/db");
  const { runSeed } = await import("./seed-lib");
  try {
    console.log(`Seeding ${host}…`);
    const report = await runSeed(password);
    console.log(`Created: ${report.created.length}. Already there: ${report.existing.length}.`);
    for (const line of report.created) console.log(`  + ${line}`);
    if (report.skipped.length > 0) {
      console.warn(`Skipped: ${report.skipped.length}`);
      for (const line of report.skipped) console.warn(`  ! ${line}`);
    }
    console.log(
      "Merchant logins: brewhaven@, sweetcrumbs@, habi@, lakad@, gadgetnook@, lolanena@ (all @jcbstore.test),",
    );
    console.log("password: SEED_DEMO_PASSWORD.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
