import "server-only";
import { prisma } from "@/lib/db";
import type { ProfileStatus } from "@/server/domain/merchant";

// Admin views of affiliate applications (US-21). Callers must have checked requireAdmin():
// these return GCash numbers, which only owners and admins may see (NFR-SEC-08).

export const AFFILIATE_STATUSES: ProfileStatus[] = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"];

/** How many profiles have each status. */
export async function countAffiliatesByStatus(): Promise<Record<ProfileStatus, number>> {
  const rows = await prisma.affiliateProfile.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<ProfileStatus, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 };
  for (const row of rows) counts[row.status] = row._count._all;
  return counts;
}

export function countPendingAffiliates(): Promise<number> {
  return prisma.affiliateProfile.count({ where: { status: "PENDING" } });
}

const person = { select: { name: true, email: true } } as const;

/** One status, oldest first, so the longest-waiting applications come first. */
export function listAffiliatesByStatus(status: ProfileStatus) {
  return prisma.affiliateProfile.findMany({
    where: { status },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, code: true, status: true, createdAt: true, updatedAt: true, user: person },
  });
}

/** Everything about one application, including who decided last. */
export function getAffiliateForAdmin(id: string) {
  return prisma.affiliateProfile.findUnique({
    where: { id },
    select: {
      id: true,
      code: true,
      promotionNote: true,
      gcashNumber: true,
      status: true,
      rejectionReason: true,
      approvedAt: true,
      reviewedAt: true,
      createdAt: true,
      updatedAt: true,
      user: person,
      reviewedBy: person,
    },
  });
}
