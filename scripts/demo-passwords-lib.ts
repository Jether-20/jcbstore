/**
 * Sets a new password on the seeded merchant owner accounts (docs/seed-data.md). Used when the
 * password the seed ran with is lost. Only the seed's @jcbstore.test owner emails are touched, and
 * only their email-and-password login; their sessions end so the old password stops mattering.
 */
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { MERCHANTS } from "./seed-data";

export type ResetReport = { reset: string[]; missing: string[] };

export const DEMO_OWNER_EMAILS: readonly string[] = MERCHANTS.map((m) => m.owner.email);

export async function resetDemoPasswords(password: string): Promise<ResetReport> {
  const report: ResetReport = { reset: [], missing: [] };
  for (const email of DEMO_OWNER_EMAILS) {
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, accounts: { where: { providerId: "credential" }, select: { id: true } } },
    });
    const account = user?.accounts[0];
    if (!user || !account) {
      report.missing.push(email);
      continue;
    }
    const hash = await hashPassword(password);
    await prisma.$transaction([
      prisma.account.update({ where: { id: account.id }, data: { password: hash } }),
      prisma.session.deleteMany({ where: { userId: user.id } }),
    ]);
    report.reset.push(email);
  }
  return report;
}
