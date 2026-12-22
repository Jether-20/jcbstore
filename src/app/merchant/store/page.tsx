import type { Metadata } from "next";
import Link from "next/link";
import { requireMerchant } from "@/server/auth/session";
import { getOwnStoreProfile } from "@/server/services/merchant-store";
import { storeHref } from "@/server/domain/product-list";
import { StoreProfileForm } from "./StoreProfileForm";

export const metadata: Metadata = { title: "Store" };

/** A merchant edits their own store profile (US-38). The store name and link cannot be changed. */
export default async function MerchantStorePage() {
  const { merchant } = await requireMerchant();
  const store = await getOwnStoreProfile(merchant.id);
  const href = storeHref(store.slug);

  return (
    <div className="max-w-xl space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Store</h1>
        <p className="text-sm text-neutral-600">Keep your store details current.</p>
      </div>

      <dl className="space-y-4 rounded-xl border border-neutral-200 bg-white p-4">
        <div className="space-y-1">
          <dt className="text-sm font-medium text-neutral-600">Store name</dt>
          <dd className="break-words text-neutral-900">{store.storeName}</dd>
        </div>
        <div className="space-y-1">
          <dt className="text-sm font-medium text-neutral-600">Store link</dt>
          <dd>
            <Link href={href} className="font-medium break-all text-primary-700 hover:underline">
              {href}
            </Link>
          </dd>
        </div>
        <p className="text-sm text-neutral-600">The store name and link cannot be changed.</p>
      </dl>

      <StoreProfileForm
        saved={{ description: store.description, contactNumber: store.contactNumber, gcashNumber: store.gcashNumber }}
      />
    </div>
  );
}
