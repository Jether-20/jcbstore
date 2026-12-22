"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowLeftRight, ClipboardList, LayoutDashboard, Menu, Package, Store, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

// docs/05 8.6: Dashboard, Products, Orders, Payouts (US-30; "Earnings" in the wireframe), Store (US-38).
const ITEMS = [
  { href: "/merchant", label: "Dashboard", icon: LayoutDashboard },
  { href: "/merchant/products", label: "Products", icon: Package },
  { href: "/merchant/orders", label: "Orders", icon: ClipboardList },
  { href: "/merchant/payouts", label: "Payouts", icon: Wallet },
  { href: "/merchant/store", label: "Store", icon: Store },
];

function NavLinks({ onNavigate, isAffiliate }: { onNavigate?: () => void; isAffiliate: boolean }) {
  const pathname = usePathname();
  return (
    <ul className="space-y-1">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        // /merchant is active only on itself; other items also for their sub-pages.
        const active = href === "/merchant" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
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
      {/* docs/05 Dashboard layout: users who are also affiliates can switch dashboards. */}
      {isAffiliate && (
        <li className="border-t border-neutral-200 pt-1">
          <Link
            href="/affiliate/dashboard"
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-neutral-600 transition-colors hover:bg-neutral-100"
          >
            <ArrowLeftRight className="size-5" aria-hidden />
            Affiliate dashboard
          </Link>
        </li>
      )}
    </ul>
  );
}

/** Merchant sidebar (docs/05 8.6): 240px on desktop, a sheet from a menu button on mobile. */
export function MerchantNav({ storeName, isAffiliate = false }: { storeName: string; isAffiliate?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav aria-label="Merchant" className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-8 rounded-xl border border-neutral-200 bg-white p-3">
          <p className="truncate px-3 pb-2 text-sm font-semibold text-neutral-900">{storeName}</p>
          <NavLinks isAffiliate={isAffiliate} />
        </div>
      </nav>
      <div className="md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline">
              <Menu aria-hidden />
              Store menu
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-60 bg-white p-3">
            <SheetHeader className="px-3">
              <SheetTitle className="truncate">{storeName}</SheetTitle>
            </SheetHeader>
            <nav aria-label="Merchant">
              <NavLinks onNavigate={() => setOpen(false)} isAffiliate={isAffiliate} />
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
