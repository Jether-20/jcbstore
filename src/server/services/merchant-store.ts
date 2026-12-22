import "server-only";
import { prisma } from "@/lib/db";
import type { StoreProfile } from "@/lib/validation/merchant";

/**
 * The merchant's own store profile, for /merchant/store (US-38). The caller passes the merchant id
 * from requireMerchant(), never from the form.
 */
export function getOwnStoreProfile(merchantId: string) {
  return prisma.merchantProfile.findUniqueOrThrow({
    where: { id: merchantId },
    select: { storeName: true, slug: true, description: true, contactNumber: true, gcashNumber: true },
  });
}

export type StoreProfileResult = { ok: true; slug: string } | { ok: false };

/**
 * Saves the description, contact number and GCash number of an APPROVED merchant (US-38). The store
 * name, slug and status are never written. Only a row that is still APPROVED is changed, so a
 * suspension made since the page was opened wins. An open payout request keeps its own GCash number
 * (it was copied when the payee asked), so a new number applies to the next request only. A GCash
 * change is logged with the user and merchant ids, never the number.
 */
export async function updateStoreProfile(
  merchantId: string,
  userId: string,
  profile: StoreProfile,
): Promise<StoreProfileResult> {
  return prisma.$transaction(async (tx) => {
    const before = await tx.merchantProfile.findUnique({
      where: { id: merchantId },
      select: { gcashNumber: true, slug: true },
    });
    if (!before) return { ok: false };
    const { count } = await tx.merchantProfile.updateMany({
      where: { id: merchantId, status: "APPROVED" },
      data: {
        description: profile.description,
        contactNumber: profile.contactNumber,
        gcashNumber: profile.gcashNumber,
      },
    });
    if (count !== 1) return { ok: false };
    if (before.gcashNumber !== profile.gcashNumber) {
      console.info("updateStoreProfile: GCash number changed", { userId, merchantId });
    }
    return { ok: true, slug: before.slug };
  });
}
