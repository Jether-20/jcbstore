import Link from "next/link";
import { ShoppingCart } from "lucide-react";
import { getCurrentUser } from "@/server/auth/session";
import { getCartCount } from "@/lib/cart";
import { logoutAction } from "@/app/(auth)/actions";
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
            <Link href="/affiliate">Affiliate program</Link>
          </Button>
          {user?.role === "ADMIN" && (
            <Button variant="ghost" asChild>
              <Link href="/admin">Admin</Link>
            </Button>
          )}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          {user ? (
            <>
              <Button variant="ghost" asChild className="hidden sm:inline-flex">
                <Link href="/account">{user.name}</Link>
              </Button>
              <form action={logoutAction}>
                <Button variant="ghost">Log out</Button>
              </form>
            </>
          ) : (
            <Button variant="ghost" asChild>
              <Link href="/login">Log in</Link>
            </Button>
          )}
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
