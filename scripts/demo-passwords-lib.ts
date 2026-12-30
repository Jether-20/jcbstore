/**
 * Sets a new password on the seeded demo accounts (docs/seed-data.md): the merchant owners and the
 * customer and affiliates of the demo activity (TS-13). Used when the
 * password the seed ran with is lost. Only the seed's @jcbstore.test emails are touched, and
 * only their email-and-password login; their sessions end so the old password stops mattering.
 */
import { hashPassword } from "better-auth/crypto";
import { prisma } from "@/lib/db";
import { ACTIVITY_ACCOUNTS } from "./demo-activity-data";
import { MERCHANTS } from "./seed-data";

export type ResetReport = { reset: string[]; missing: string[] };

export const DEMO_EMAILS: readonly string[] = [
  ...MERCHANTS.map((m) => m.owner.email),
  ...Object.values(ACTIVITY_ACCOUNTS).map((a) => a.email),
];

export async function resetDemoPasswords(password: string): Promise<ResetReport> {
  const report: ResetReport = { reset: [], missing: [] };
  for (const email of DEMO_EMAILS) {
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
