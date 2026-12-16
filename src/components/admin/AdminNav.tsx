"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Menu, Store, Tags } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard },
  { href: "/admin/merchants", label: "Merchants", icon: Store },
  { href: "/admin/categories", label: "Categories", icon: Tags },
];

function NavLinks({ onNavigate, pendingMerchants }: { onNavigate?: () => void; pendingMerchants: number }) {
  const pathname = usePathname();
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
              {href === "/admin/merchants" && pendingMerchants > 0 && (
                <span className="ml-auto rounded-full bg-warning-50 px-2 text-xs font-medium text-warning-800 tabular-nums">
                  {pendingMerchants}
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
export function AdminNav({ pendingMerchants = 0 }: { pendingMerchants?: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <nav aria-label="Admin" className="hidden w-60 shrink-0 md:block">
        <div className="sticky top-36 rounded-xl border border-neutral-200 bg-white p-3">
          <p className="px-3 pb-2 text-xs font-medium text-neutral-600">Admin</p>
          <NavLinks pendingMerchants={pendingMerchants} />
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
              <NavLinks onNavigate={() => setOpen(false)} pendingMerchants={pendingMerchants} />
            </nav>
          </SheetContent>
        </Sheet>
      </div>
    </>
  );
}
