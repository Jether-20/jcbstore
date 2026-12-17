import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/server/auth/session";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Admin" };

// Placeholder until the admin dashboard totals are built (US-36). Only admins get here (US-04).
export default async function AdminPage() {
  await requireAdmin();

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Admin</h1>
      <p className="text-muted-foreground">Sales, orders and payout totals show here soon.</p>
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/admin/merchants">Review merchants</Link>
        </Button>
        <Button asChild>
          <Link href="/admin/affiliates">Review affiliates</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/admin/categories">Manage categories</Link>
        </Button>
      </div>
    </div>
  );
}
