"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, Coins, LayoutDashboard, Link2, Menu, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

// docs/05 8.7: Dashboard, Links, Commissions, Payouts (the last two since US-30).
const ITEMS = [
  { href: "/affiliate/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/affiliate/links", label: "Links", icon: Link2 },
  { href: "/affiliate/commissions", label: "Commissions", icon: Coins },
  { href: "/affiliate/payouts", label: "Payouts", icon: Wallet },
];

function NavLinks({ onNavigate, isMerchant }: { onNavigate?: () => void; isMerchant: boolean }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <li key={href}>
            <Link
              href={href}
              onClick={onNavigate}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
                active ? "bg-primary-50 text-primary-700" : "text-neutral-600 hover:bg-neutral-100",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </Link>
          </li>
        );
      })}
      {/* docs/05 Dashboard layout: users who are also merchants can switch dashboards. */}
      {isMerchant && (
        <li className="border-t border-neutral-200 pt-1">
          <Link
            href="/merchant"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100"
          >
            <ArrowLeftRight className="size-5" aria-hidden />
            Merchant dashboard
          </Link>
        </li>
      )}
    </ul>
  );
}

/** Affiliate sidebar (docs/05 8.7): 240px on desktop, a sheet from a menu button on mobile. */
export function AffiliateNav({ code, isMerchant }: { code: string | null; isMerchant: boolean }) {
  const [open, setOpen] = useState(false);
  const title = code ? `Affiliate · ${code}` : "Affiliate";
  return (
    <>
      <nav aria-label="Affiliate" className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-8 rounded-xl border border-neutral-200 bg-white p-3">
          <p className="truncate px-3 pb-2 text-sm font-semibold text-neutral-900">{title}</p>
          <NavLinks isMerchant={isMerchant} />
        </div>
      </nav>
      <div className="md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline">
              <Menu aria-hidden />
              Affiliate menu
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-60 bg-white p-3">
            <SheetHeader className="px-3">
              <SheetTitle className="truncate">{title}</SheetTitle>
            </SheetHeader>
            <nav aria-label="Affiliate">
              <NavLinks onNavigate={() => setOpen(false)} isMerchant={isMerchant} />
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
