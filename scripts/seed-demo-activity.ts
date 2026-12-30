/**
 * Adds the demo activity of docs/seed-data.md section 6 (TS-13) to a store that `db:seed` already
 * filled: a customer, the affiliate MARIA01 and a pending affiliate application, 120 referral clicks,
 * 15 paid orders over the past 30 days, approvals and one paid payout per role. Safe to run twice: it
 * only does what is missing. The new accounts use the password in SEED_DEMO_PASSWORD.
 *
 *   npm run demo:activity               development (.env.local)
 *   npm run demo:activity:production    production: 16+ characters, asks you to confirm the host
 *
 * Both run with `--conditions=react-server`, because the services import "server-only".
 */
import { loadEnvConfig } from "@next/env";
import { confirmHost } from "./confirm-host";

loadEnvConfig(process.cwd());

const production = process.argv.includes("--production");

async function main() {
  const password = process.env.SEED_DEMO_PASSWORD ?? "";
  const min = production ? 16 : 8;
  if (password.length < min) {
    throw new Error(`Set SEED_DEMO_PASSWORD (at least ${min} characters${production ? " in production" : ""}).`);
  }
  const host = new URL(process.env.DATABASE_URL ?? "postgres://unknown").hostname;
  if (production) await confirmHost(host, "adds demo accounts, orders, clicks and payouts");

  // Imported after the env files are loaded: the clients read DATABASE_URL when they are created.
  const { prisma } = await import("@/lib/db");
  const { runDemoActivity } = await import("./demo-activity-lib");
  try {
    console.log(`Adding demo activity to ${host}…`);
    const report = await runDemoActivity(password);
    console.log(`Created: ${report.created.length}. Already there: ${report.existing.length}.`);
    for (const line of report.created) console.log(`  + ${line}`);
    if (report.skipped.length > 0) {
      console.warn(`Skipped: ${report.skipped.length}`);
      for (const line of report.skipped) console.warn(`  ! ${line}`);
    }
    console.log("Logins: customer@, maria@, juan@ (all @jcbstore.test), password: SEED_DEMO_PASSWORD.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
