import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { listProductPage } from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

/** Hero photo tiles: each opens the category it shows (slugs from docs/seed-data.md). */
const HERO_TILES = [
  { image: "coffee", label: "Coffee", category: "coffee", alt: "Latte, coffee beans and a pour-over brewer" },
  { image: "pastries", label: "Pastries", category: "pastries-and-bread", alt: "Bread, croissant and cinnamon rolls" },
  { image: "tech", label: "Tech", category: "tech-accessories", alt: "Keyboard, headphones, earbuds and power bank" },
  { image: "bags", label: "Bags", category: "fashion-and-accessories", alt: "Canvas tote bag and everyday items" },
  {
    image: "apparel",
    label: "Apparel",
    category: "fashion-and-accessories",
    alt: "Leather bag, hat, sweater and wallet",
  },
  { image: "home", label: "Home", category: "home-and-living", alt: "Potted plants, candle and ceramic tableware" },
] as const;

export default async function HomePage() {
  const featured = await listProductPage(1, 4);

  return (
    <div className="space-y-16">
      {/* No prefetch on the two application links: guests are sent to the login page, so it is wasted. */}
      <section className="grid items-center gap-8 rounded-3xl bg-primary px-8 py-14 text-primary-foreground sm:grid-cols-2 sm:px-12">
        <div className="space-y-5">
          <p className="text-sm font-medium tracking-widest text-brand-light uppercase">New season essentials</p>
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
              <Link href="/account/become-affiliate" prefetch={false}>
                Become an affiliate
              </Link>
            </Button>
            <Button size="lg" variant="outline" className="border-primary-foreground/30 bg-transparent" asChild>
              <Link href="/account/become-merchant" prefetch={false}>
                Sell with us
              </Link>
            </Button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {HERO_TILES.map((t) => (
            <Link
              key={t.image}
              href={`/products?category=${t.category}`}
              className="group relative aspect-[4/3] overflow-hidden rounded-xl bg-primary-foreground/10 ring-1 ring-primary-foreground/10"
            >
              <Image
                src={`/images/hero/${t.image}.webp`}
                alt={t.alt}
                fill
                sizes="(min-width: 1024px) 200px, (min-width: 640px) 25vw, 50vw"
                className="object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2.5 py-0.5 text-xs font-medium tracking-wide text-white uppercase">
                {t.label}
              </span>
            </Link>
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
