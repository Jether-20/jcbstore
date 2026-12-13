import type { Metadata } from "next";
import Link from "next/link";
import { prisma } from "@/lib/db";
import { requireUser } from "@/server/auth/session";
import { merchantApplyState, type MerchantApplyState } from "@/server/domain/merchant";
import { formatPhMobile } from "@/server/domain/phone";
import { formatDate } from "@/lib/format";
import { MerchantApplicationForm } from "./MerchantApplicationForm";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const metadata: Metadata = { title: "Become a merchant" };

const BADGE_LABELS: Partial<Record<MerchantApplyState, string>> = { pending: "Pending review" };

type Profile = {
  storeName: string;
  description: string;
  contactNumber: string;
  gcashNumber: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  rejectionReason: string | null;
  updatedAt: Date;
};

/** The application as sent. Only the owner sees this page, so the GCash number is shown (NFR-SEC-08). */
function ApplicationDetails({ profile }: { profile: Profile }) {
  const rows = [
    ["Store name", profile.storeName],
    ["Store description", profile.description],
    ["Contact number", formatPhMobile(profile.contactNumber)],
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

const MESSAGES: Record<"pending" | "approved" | "suspended", string> = {
  pending: "We are reviewing your application. You can start selling once an admin approves it.",
  approved: "Your store is approved. Add products and manage orders from your dashboard.",
  suspended: "Your store is suspended. Contact JCBSTORE support if you think this is a mistake.",
};

// US-06 (FR-MER-01, FR-MER-02): apply as a merchant, then see the application status here.
// Under /account (any logged-in user), because /merchant/* is only for approved merchants (US-04).
export default async function BecomeMerchantPage() {
  const user = await requireUser();
  const profile = await prisma.merchantProfile.findUnique({
    where: { userId: user.id },
    select: {
      storeName: true,
      description: true,
      contactNumber: true,
      gcashNumber: true,
      status: true,
      rejectionReason: true,
      updatedAt: true,
    },
  });
  const state = merchantApplyState(user.role, profile?.status ?? null);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold">Become a merchant</h1>
        <p className="text-neutral-600">Sell your products on JCBSTORE. An admin reviews every application.</p>
      </div>

      {state === "admin" && (
        <Card>
          <CardContent>
            <p>Admin accounts cannot apply as merchants.</p>
          </CardContent>
        </Card>
      )}

      {state === "apply" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-xl">Your store</CardTitle>
            <CardDescription>All fields are required.</CardDescription>
          </CardHeader>
          <CardContent>
            <MerchantApplicationForm />
          </CardContent>
        </Card>
      )}

      {profile && state !== "admin" && state !== "apply" && (
        <Card>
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
                  {profile.rejectionReason && (
                    <p className="mt-1 whitespace-pre-line">Reason: {profile.rejectionReason}</p>
                  )}
                  <p className="mt-1">You can fix your details below and apply again.</p>
                </div>
                <MerchantApplicationForm
                  reapply
                  initial={{
                    storeName: profile.storeName,
                    description: profile.description,
                    contactNumber: profile.contactNumber,
                    gcashNumber: profile.gcashNumber,
                    gcashSameAsContact: profile.gcashNumber === profile.contactNumber,
                  }}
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
                    <Link href="/merchant">Go to merchant dashboard</Link>
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
