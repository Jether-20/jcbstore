import type { Metadata } from "next";
import Link from "next/link";
import { requireAffiliate } from "@/server/auth/session";
import { getOrigin } from "@/lib/origin";
import { getSettings } from "@/lib/settings";
import { referralLink } from "@/server/domain/affiliate";
import { CopyField } from "@/components/CopyField";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Your links" };

// US-22 (FR-AFF-03): the affiliate's referral code and store link. Product links are on each product page.
export default async function AffiliateLinksPage() {
  const { affiliate } = await requireAffiliate();
  const [origin, settings] = await Promise.all([getOrigin(), getSettings()]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Your links</h1>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Referral code</CardTitle>
          <CardDescription>Every link you share carries this code. It never changes.</CardDescription>
        </CardHeader>
        <CardContent>
          {affiliate.code ? (
            <p className="font-mono text-2xl font-semibold tracking-wide text-brand">{affiliate.code}</p>
          ) : (
            <p className="text-neutral-600">Your code is being created. Refresh the page in a moment.</p>
          )}
        </CardContent>
      </Card>

      {affiliate.code && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">Store link</CardTitle>
            <CardDescription>
              Opens the JCBSTORE home page. Anything a shopper buys within {settings.attributionDays} days of their last
              click on your link earns you a commission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <CopyField label="Your store link" value={referralLink(origin, "/", affiliate.code)} />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Product links</CardTitle>
          <CardDescription>
            Open any product while logged in: a box under the description shows that product&apos;s link and what you
            earn per sale.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link href="/products">Browse products</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
