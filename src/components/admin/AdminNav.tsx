"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Banknote,
  ClipboardList,
  LayoutDashboard,
  Megaphone,
  Menu,
  Package,
  Settings,
  Store,
  Tags,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/merchants", label: "Merchants", icon: Store },
  { href: "/admin/affiliates", label: "Affiliates", icon: Megaphone },
  { href: "/admin/categories", label: "Categories", icon: Tags },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/orders", label: "Orders", icon: ClipboardList },
  { href: "/admin/earnings", label: "Earnings", icon: Wallet },
  { href: "/admin/payouts", label: "Payouts", icon: Banknote },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

type Pending = { pendingMerchants: number; pendingAffiliates: number };

function NavLinks({ onNavigate, pendingMerchants, pendingAffiliates }: Pending & { onNavigate?: () => void }) {
  const pathname = usePathname();
  // Pending applications per sidebar item, shown as a badge.
  const pending: Record<string, number> = {
    "/admin/merchants": pendingMerchants,
    "/admin/affiliates": pendingAffiliates,
  };
  return (
    <ul className="space-y-1">
      {ITEMS.map(({ href, label, icon: Icon }) => {
        // /admin is active only on itself; other items also for their sub-pages.
        const active = href === "/admin" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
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
              {(pending[href] ?? 0) > 0 && (
                <span className="ml-auto rounded-full bg-warning-50 px-2 text-xs font-medium text-warning-800 tabular-nums">
                  {pending[href]}
                  <span className="sr-only"> pending</span>
                </span>
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Admin sidebar (docs/05 Dashboard layout): 240px on desktop, a sheet from a menu button on mobile. */
export function AdminNav({ pendingMerchants = 0, pendingAffiliates = 0 }: Partial<Pending>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav aria-label="Admin" className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-8 rounded-xl border border-neutral-200 bg-white p-3">
          <p className="px-3 pb-2 text-xs font-medium text-neutral-600">Admin</p>
          <NavLinks pendingMerchants={pendingMerchants} pendingAffiliates={pendingAffiliates} />
        </div>
      </nav>
      <div className="md:hidden">
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline">
              <Menu aria-hidden />
              Admin menu
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-60 bg-white p-3">
            <SheetHeader className="px-3">
              <SheetTitle>Admin</SheetTitle>
            </SheetHeader>
            <nav aria-label="Admin">
              <NavLinks
                onNavigate={() => setOpen(false)}
                pendingMerchants={pendingMerchants}
                pendingAffiliates={pendingAffiliates}
              />
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
