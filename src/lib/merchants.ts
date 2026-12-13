import "server-only";
import { prisma } from "@/lib/db";
import type { ProfileStatus } from "@/server/domain/merchant";

// Admin views of merchant applications (US-07). Callers must have checked requireAdmin():
// these return GCash numbers, which only owners and admins may see (NFR-SEC-08).

export const MERCHANT_STATUSES: ProfileStatus[] = ["PENDING", "APPROVED", "REJECTED", "SUSPENDED"];

/** How many profiles have each status. */
export async function countMerchantsByStatus(): Promise<Record<ProfileStatus, number>> {
  const rows = await prisma.merchantProfile.groupBy({ by: ["status"], _count: { _all: true } });
  const counts: Record<ProfileStatus, number> = { PENDING: 0, APPROVED: 0, REJECTED: 0, SUSPENDED: 0 };
  for (const row of rows) counts[row.status] = row._count._all;
  return counts;
}

export function countPendingMerchants(): Promise<number> {
  return prisma.merchantProfile.count({ where: { status: "PENDING" } });
}

const owner = { select: { name: true, email: true } } as const;

/** One status, oldest first, so the longest-waiting applications come first. */
export function listMerchantsByStatus(status: ProfileStatus) {
  return prisma.merchantProfile.findMany({
    where: { status },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, storeName: true, status: true, createdAt: true, updatedAt: true, user: owner },
  });
}

export type MerchantListRow = Awaited<ReturnType<typeof listMerchantsByStatus>>[number];

/** Everything about one application, including who decided last. */
export function getMerchantForAdmin(id: string) {
  return prisma.merchantProfile.findUnique({
    where: { id },
    select: {
      id: true,
      userId: true,
      storeName: true,
      slug: true,
      description: true,
      contactNumber: true,
      gcashNumber: true,
      status: true,
      rejectionReason: true,
      approvedAt: true,
      reviewedAt: true,
      createdAt: true,
      updatedAt: true,
      user: owner,
      reviewedBy: owner,
    },
  });
}
