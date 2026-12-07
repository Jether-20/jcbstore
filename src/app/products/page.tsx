import type { Metadata } from "next";
import Link from "next/link";
import { listCategories, listProducts } from "@/lib/products";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "Shop" };

export default async function ProductsPage(props: PageProps<"/products">) {
  const { category } = await props.searchParams;
  const active = typeof category === "string" ? category : undefined;
  const categories = await listCategories();
  const products = await listProducts(active && categories.includes(active) ? active : undefined);

  return (
    <div className="space-y-6">
      <h1 className="text-3xl font-bold">Shop</h1>
      <div className="flex flex-wrap gap-2">
        <Button variant={!active ? "default" : "outline"} asChild>
          <Link href="/products">All</Link>
        </Button>
        {categories.map((c) => (
          <Button key={c} variant={active === c ? "default" : "outline"} asChild>
            <Link href={`/products?category=${encodeURIComponent(c)}`}>{c}</Link>
          </Button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4">
        {products.map((p) => (
          <ProductCard key={p.id} product={p} />
        ))}
      </div>
    </div>
  );
}
