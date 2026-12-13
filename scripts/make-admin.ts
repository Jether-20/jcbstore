/**
 * Make an existing account an admin (US-05). Used once per environment that is not seeded,
 * mainly production: register a normal account on the site first, then run
 *
 *   npm run admin:promote -- you@example.com
 *
 * It never creates accounts and never takes or stores a password. Safe to run twice.
 * Uses DATABASE_URL from the environment, else from .env.local (same loader as `next dev`).
 */
import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run admin:promote -- <email of an existing account>");
    process.exit(1);
  }

  // Imported after the env files are loaded: the client reads DATABASE_URL when it is created.
  const { prisma } = await import("@/lib/db");
  try {
    const host = new URL(process.env.DATABASE_URL ?? "postgres://unknown").hostname;
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (!user) {
      console.error(`No account with the email ${email} on ${host}. Register it on the site first.`);
      process.exitCode = 1;
      return;
    }
    if (user.role === "ADMIN") {
      console.log(`${email} is already an admin on ${host}.`);
      return;
    }
    await prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
    console.log(`${email} is now an admin on ${host}. They get admin access on their next page load.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
