import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, CircleX } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { AFFILIATE_RULES, getAffiliateByUserId } from "@/lib/affiliate";
import { listProducts } from "@/lib/products";
import { formatMoney, formatPercent } from "@/lib/format";
import { joinAffiliateAction } from "@/lib/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Affiliate program" };

export default async function AffiliatePage() {
  const user = await getCurrentUser();
  const affiliate = user ? await getAffiliateByUserId(user.id) : undefined;

  const rates = new Map<string, number>();
  for (const p of await listProducts()) rates.set(p.category, p.commissionBps);

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <section className="space-y-4 text-center">
        <p className="text-sm font-semibold tracking-widest text-brand uppercase">JCBSTORE Affiliates</p>
        <h1 className="text-4xl font-bold">Earn by recommending products you like.</h1>
        <p className="text-muted-foreground">
          A simple, single-tier program. You share a link, a shopper buys, you earn a percentage of that sale.
          That&apos;s the whole thing.
        </p>
        <div className="pt-2">
          {affiliate ? (
            <Button size="lg" asChild>
              <Link href="/affiliate/dashboard">Go to your dashboard</Link>
            </Button>
          ) : user ? (
            <form action={joinAffiliateAction}>
              <Button size="lg" variant="brand">
                Join free — get my link
              </Button>
            </form>
          ) : (
            <Button size="lg" variant="brand" asChild>
              <Link href="/register?next=/affiliate">Create an account to join</Link>
            </Button>
          )}
        </div>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Commission rates</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[...rates].map(([category, bps]) => (
              <li key={category} className="flex justify-between rounded-lg bg-muted px-4 py-3">
                <span>{category}</span>
                <span className="font-semibold">{formatPercent(bps)}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <section className="grid gap-6 sm:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-brand">
              <CircleCheck className="size-5" /> How you earn
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5">
              <li>A percentage of each product sold through your link.</li>
              <li>Attribution lasts {AFFILIATE_RULES.cookieDays} days after a click; the last link clicked wins.</li>
              <li>
                Commissions are held {AFFILIATE_RULES.holdDays} days for refunds, then approved and paid out (minimum{" "}
                {formatMoney(AFFILIATE_RULES.minPayoutCents)}).
              </li>
              <li>Shoppers pay the same price whether or not they use a link.</li>
            </ul>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <CircleX className="size-5" /> What this is not
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="list-disc space-y-2 pl-5">
              <li>
                <strong>Not MLM.</strong> There are no downlines, levels or teams.
              </li>
              <li>No rewards for recruiting other affiliates — only product sales count.</li>
              <li>No joining fee, starter kit or purchase requirement.</li>
              <li>No commission on your own purchases, and none on refunded orders.</li>
            </ul>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
