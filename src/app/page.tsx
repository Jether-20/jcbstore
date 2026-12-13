import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { listProducts } from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default async function HomePage() {
  const featured = (await listProducts()).slice(0, 4);

  return (
    <div className="space-y-16">
      <section className="grid items-center gap-8 rounded-3xl bg-primary px-8 py-14 text-primary-foreground sm:grid-cols-2 sm:px-12">
        <div className="space-y-5">
          <p className="text-sm font-medium tracking-widest text-brand uppercase">New season essentials</p>
          <h1 className="text-4xl leading-tight font-bold sm:text-5xl">Everyday gear, honestly priced.</h1>
          <p className="text-primary-foreground/70">
            Shop tech, bags, apparel and home goods. Love something? Share it and earn a commission on every sale you
            refer.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" variant="secondary" asChild>
              <Link href="/products">Shop now</Link>
            </Button>
            <Button size="lg" variant="brand" asChild>
              <Link href="/account/become-affiliate">Become an affiliate</Link>
            </Button>
            <Button size="lg" variant="outline" className="border-primary-foreground/30 bg-transparent" asChild>
              <Link href="/account/become-merchant">Sell with us</Link>
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-3 text-5xl">
          {["🎧", "🎒", "👟", "☕", "⌚", "🪴"].map((e) => (
            <div
              key={e}
              className="flex aspect-square items-center justify-center rounded-2xl bg-primary-foreground/10"
            >
              {e}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-5">
        <div className="flex items-end justify-between">
          <h2 className="text-2xl font-semibold">Featured</h2>
          <Button variant="link" asChild>
            <Link href="/products">
              View all <ArrowRight />
            </Link>
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {featured.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
        </div>
      </section>

      <Card>
        <CardContent className="grid gap-8 py-4 sm:grid-cols-3">
          {[
            ["Share a link", "Join free and get a personal link for any product in the store."],
            ["Someone buys", "When a shopper buys through your link within 30 days, the sale is yours."],
            ["You earn", "Earn 8–15% of the product price. No recruiting, no downlines, no fees."],
          ].map(([title, body], i) => (
            <div key={title} className="space-y-2">
              <p className="text-sm font-semibold text-brand">Step {i + 1}</p>
              <h3 className="font-semibold">{title}</h3>
              <p className="text-muted-foreground">{body}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
