import type { Metadata } from "next";
import Link from "next/link";
import { CircleCheck, CircleX } from "lucide-react";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { getSettings } from "@/lib/settings";
import { listProducts } from "@/lib/products";
import { formatDate, formatPercent } from "@/lib/format";
import { formatReturnWindow } from "@/server/domain/earnings";
import { formatPeso } from "@/server/domain/money";
import { formatPhMobile } from "@/server/domain/phone";
import { affiliateApplyState, commissionRanges, type AffiliateApplyState } from "@/server/domain/affiliate";
import { AffiliateApplicationForm } from "./AffiliateApplicationForm";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Affiliate program" };

const BADGE_LABELS: Partial<Record<AffiliateApplyState, string>> = { pending: "Pending review" };

const MESSAGES: Record<"pending" | "approved" | "suspended", string> = {
  pending: "We are reviewing your application. You can start sharing links once an admin approves it.",
  approved: "You are an approved affiliate. Get your links and follow your earnings on your dashboard.",
  suspended: "Your affiliate account is suspended. Your links do not earn commissions while it is suspended.",
};

const rangeLabel = ({ minBps, maxBps }: { minBps: number; maxBps: number }) =>
  minBps === maxBps ? formatPercent(minBps) : `${formatPercent(minBps)}–${formatPercent(maxBps)}`;

type Profile = {
  promotionNote: string;
  gcashNumber: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  code: string | null;
  rejectionReason: string | null;
  updatedAt: Date;
};

/** The application as sent. Only the owner sees this page, so the GCash number is shown (NFR-SEC-08). */
function ApplicationDetails({ profile }: { profile: Profile }) {
  const rows = [
    ...(profile.code ? [["Referral code", profile.code]] : []),
    ["How you will promote", profile.promotionNote],
    ["GCash payout number", formatPhMobile(profile.gcashNumber)],
  ];
  return (
    <dl className="grid gap-4 sm:grid-cols-[10rem_1fr]">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-sm font-medium text-neutral-600">{label}</dt>
          <dd className="break-words whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ApplicationCard({ state, profile }: { state: AffiliateApplyState; profile: Profile | null }) {
  if (state === "admin")
    return (
      <Card>
        <CardContent>
          <p>Admin accounts cannot apply as affiliates.</p>
        </CardContent>
      </Card>
    );

  if (state === "apply" || !profile)
    return (
      <Card id="apply">
        <CardHeader>
          <CardTitle className="text-xl">Apply as an affiliate</CardTitle>
          <CardDescription>Free to join. An admin reviews every application. All fields are required.</CardDescription>
        </CardHeader>
        <CardContent>
          <AffiliateApplicationForm />
        </CardContent>
      </Card>
    );

  return (
    <Card id="apply">
      <CardHeader>
        <div className="flex flex-wrap items-center gap-3">
          <CardTitle className="text-xl">Your application</CardTitle>
          <StatusBadge status={profile.status} label={BADGE_LABELS[state]} />
        </div>
        <CardDescription>Last updated {formatDate(profile.updatedAt)}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {state === "reapply" ? (
          <>
            <div className="rounded-md bg-danger-50 p-4 text-danger-800" role="status">
              <p className="font-medium">Your application was not approved.</p>
              {profile.rejectionReason && <p className="mt-1 whitespace-pre-line">Reason: {profile.rejectionReason}</p>}
              <p className="mt-1">You can update your details below and apply again.</p>
            </div>
            <AffiliateApplicationForm
              reapply
              initial={{ promotionNote: profile.promotionNote, gcashNumber: profile.gcashNumber, acceptRules: false }}
            />
          </>
        ) : (
          <>
            <p>{MESSAGES[state]}</p>
            {state === "suspended" && profile.rejectionReason && (
              <p className="rounded-md bg-danger-50 p-4 whitespace-pre-line text-danger-800">
                Reason: {profile.rejectionReason}
              </p>
            )}
            <ApplicationDetails profile={profile} />
            {state === "approved" && (
              <Button asChild>
                <Link href="/affiliate/dashboard">Go to your dashboard</Link>
              </Button>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

// US-20 (FR-AFF-01, FR-AFF-02): the program info, the application form, then the application status.
// Under /account (any logged-in user), because /affiliate/* is only for approved affiliates (US-04).
export default async function BecomeAffiliatePage() {
  const user = await requireUser();
  const [profile, settings, products] = await Promise.all([
    prisma.affiliateProfile.findUnique({
      where: { userId: user.id },
      select: {
        promotionNote: true,
        gcashNumber: true,
        status: true,
        code: true,
        rejectionReason: true,
        updatedAt: true,
      },
    }),
    getSettings(),
    listProducts(),
  ]);
  const state = affiliateApplyState(user.role, profile?.status ?? null);
  const rates = commissionRanges(
    products.map((p) => ({ category: p.category.name, commissionRateBps: p.commissionRateBps })),
  );

  return (
    <div className="mx-auto max-w-3xl space-y-10">
      <section className="space-y-4 text-center">
        <p className="text-sm font-semibold tracking-widest text-brand uppercase">JCBSTORE Affiliates</p>
        <h1 className="text-4xl font-bold">Earn by recommending products you like.</h1>
        <p className="text-muted-foreground">
          A simple, single-tier program. You share a link, a shopper buys, you earn a percentage of that sale.
          That&apos;s the whole thing.
        </p>
      </section>

      <ApplicationCard state={state} profile={profile} />

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Commission rates</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {rates.map(([category, range]) => (
              <li key={category} className="flex justify-between rounded-lg bg-muted px-4 py-3">
                <span>{category}</span>
                <span className="font-semibold">{rangeLabel(range)}</span>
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
                Commissions are approved {formatReturnWindow(settings.returnWindowDays)} after the order is delivered,
                when its return window ends, then paid out (minimum {formatPeso(settings.minPayoutCentavos)}).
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
