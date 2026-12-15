import Link from "next/link";
import { Search, ShoppingCart } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { getCartCount } from "@/lib/cart";
import { AccountMenu } from "@/components/AccountMenu";
import { LoginLink } from "@/components/LoginLink";
import { SearchForm } from "@/components/SearchForm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export async function Header() {
  const [user, cartCount] = await Promise.all([getCurrentUser(), getCartCount()]);

  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="text-lg font-bold tracking-tight">
          JCB<span className="text-brand">STORE</span>
        </Link>
        <nav className="hidden items-center gap-1 sm:flex">
          <Button variant="ghost" asChild>
            <Link href="/products">Shop</Link>
          </Button>
          <Button variant="ghost" asChild>
            <Link href="/account/become-affiliate">Affiliate program</Link>
          </Button>
          {user?.role === "ADMIN" && (
            <Button variant="ghost" asChild>
              <Link href="/admin">Admin</Link>
            </Button>
          )}
        </nav>
        {/* docs/05 Store layout: search in the center on desktop, an icon on mobile. */}
        <SearchForm id="header-search" className="mx-auto hidden w-full max-w-sm md:block" />
        <div className="ml-auto flex items-center gap-1 md:ml-0">
          <details className="group md:hidden">
            <summary
              className="flex size-10 cursor-pointer list-none items-center justify-center rounded-md text-neutral-700 hover:bg-neutral-100 [&::-webkit-details-marker]:hidden"
              aria-label="Search products"
            >
              <Search className="size-5" aria-hidden />
            </summary>
            <div className="absolute inset-x-0 top-16 border-b bg-white p-4 shadow-md">
              <SearchForm id="mobile-search" />
            </div>
          </details>
          {user ? <AccountMenu name={user.name} email={user.email} image={user.image} /> : <LoginLink />}
          <Button asChild className="ml-2">
            <Link href="/cart">
              <ShoppingCart />
              Cart
              <Badge variant="secondary" className="ml-0.5">
                {cartCount}
              </Badge>
            </Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
