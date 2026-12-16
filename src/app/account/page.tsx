import type { Metadata } from "next";
import Link from "next/link";
import { checkAffiliate, checkMerchant, requireUser } from "@/server/auth/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "My account" };

export default async function AccountPage() {
  const user = await requireUser();
  const isAffiliate = (await checkAffiliate()).decision === "allow";
  const isMerchant = (await checkMerchant()).decision === "allow";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Hi, {user.name}</h1>
          <p className="text-muted-foreground">{user.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" asChild>
            <Link href="/account/orders">My orders</Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href="/account/profile">Edit profile</Link>
          </Button>
          {/* Admins cannot apply as merchants (US-06). */}
          {user.role !== "ADMIN" && (
            <Button variant="outline" asChild>
              <Link href={isMerchant ? "/merchant" : "/account/become-merchant"}>
                {isMerchant ? "Merchant dashboard" : "Become a merchant"}
              </Link>
            </Button>
          )}
          <Button variant="outline" asChild>
            <Link href={isAffiliate ? "/affiliate/dashboard" : "/account/become-affiliate"}>
              {isAffiliate ? "Affiliate dashboard" : "Become an affiliate"}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
