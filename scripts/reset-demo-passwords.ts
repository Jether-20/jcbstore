/**
 * Gives the seeded merchant owner accounts a new password (all six use the same one), for when the
 * password the seed ran with is lost. It never touches any other account.
 *
 *   npm run demo:reset-passwords                 development (.env.local)
 *   npm run demo:reset-passwords -- --production production: 16+ characters, asks you to confirm the host
 *
 * The new password comes from SEED_DEMO_PASSWORD. In PowerShell set it in single quotes, so $ and `
 * are not changed: $env:SEED_DEMO_PASSWORD = 'your-password'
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
  await confirmHost(host, "sets a new password on the 6 demo merchant accounts");

  // Imported after the env files are loaded: the client reads DATABASE_URL when it is created.
  const { prisma } = await import("@/lib/db");
  const { resetDemoPasswords } = await import("./demo-passwords-lib");
  try {
    const report = await resetDemoPasswords(password);
    console.log(`New password set: ${report.reset.length}. Not found: ${report.missing.length}.`);
    for (const email of report.reset) console.log(`  + ${email}`);
    for (const email of report.missing) console.warn(`  ! ${email}: no such account with a password login`);
    console.log("Log in with the password in SEED_DEMO_PASSWORD. Wait 15 minutes if a login was locked.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
