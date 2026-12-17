import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, CircleX } from "lucide-react";
import { checkAffiliate, requireUser } from "@/server/auth/session";
import { getSettings } from "@/lib/settings";
import { listProducts } from "@/lib/products";
import { formatPercent } from "@/lib/format";
import { formatPeso } from "@/server/domain/money";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Affiliate program" };

// Info page for the affiliate program (moved from /affiliate in US-04: /affiliate/* is for approved
// affiliates only). Applying comes in US-20.
export default async function BecomeAffiliatePage() {
  await requireUser();
  const [{ decision }, settings] = await Promise.all([checkAffiliate(), getSettings()]);
  const approved = decision === "allow";

  const rates = new Map<string, number>();
  for (const p of await listProducts()) rates.set(p.category.name, p.commissionRateBps);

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
          {approved ? (
            <Button size="lg" asChild>
              <Link href="/affiliate/dashboard">Go to your dashboard</Link>
            </Button>
          ) : (
            <p className="text-sm text-muted-foreground">Applications open soon.</p>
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
              <li>Attribution lasts {settings.attributionDays} days after a click; the last link clicked wins.</li>
              <li>
                Commissions are approved when the order is delivered and its {settings.returnWindowDays}-day return
                window ends, then paid out (minimum {formatPeso(settings.minPayoutCentavos)}).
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
