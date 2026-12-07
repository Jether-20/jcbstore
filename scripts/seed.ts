/**
 * Seeds the database with demo products, accounts and affiliate history.
 * Safe to re-run: it does nothing if products already exist.
 *
 *   npm run db:seed
 */
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { affiliates, commissions, orderItems, orders, products, referralClicks, user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { calculateCommission } from "@/lib/commission";

const PRODUCTS = [
  { slug: "aero-wireless-headphones", name: "Aero Wireless Headphones", description: "Over-ear noise-cancelling headphones with 40-hour battery life and a fold-flat travel design.", category: "Electronics", emoji: "🎧", hue: 220, price: 129.99, pct: 8, stock: 40 },
  { slug: "pulse-smartwatch", name: "Pulse Smartwatch", description: "Heart-rate, sleep and workout tracking in a light aluminium case with a 7-day battery.", category: "Electronics", emoji: "⌚", hue: 200, price: 189.0, pct: 8, stock: 25 },
  { slug: "nova-mechanical-keyboard", name: "Nova Mechanical Keyboard", description: "Hot-swappable 75% keyboard with gasket mount, PBT keycaps and a quiet tactile feel.", category: "Electronics", emoji: "⌨️", hue: 260, price: 99.5, pct: 8, stock: 60 },
  { slug: "drift-portable-speaker", name: "Drift Portable Speaker", description: "Waterproof Bluetooth speaker with deep bass and a strap for the trail or the beach.", category: "Electronics", emoji: "🔊", hue: 180, price: 59.99, pct: 8, stock: 80 },
  { slug: "trailblazer-backpack", name: "Trailblazer Backpack", description: "28L weatherproof daypack with a padded laptop sleeve and hidden passport pocket.", category: "Bags", emoji: "🎒", hue: 30, price: 74.0, pct: 12, stock: 50 },
  { slug: "weekender-duffel", name: "Weekender Duffel", description: "Waxed canvas duffel with leather handles, sized for two nights away.", category: "Bags", emoji: "👜", hue: 20, price: 110.0, pct: 12, stock: 20 },
  { slug: "everyday-cotton-tee", name: "Everyday Cotton Tee", description: "Heavyweight organic cotton tee with a relaxed fit that holds its shape wash after wash.", category: "Apparel", emoji: "👕", hue: 140, price: 24.0, pct: 15, stock: 200 },
  { slug: "summit-rain-jacket", name: "Summit Rain Jacket", description: "Packable 2.5-layer shell with taped seams, pit zips and an adjustable hood.", category: "Apparel", emoji: "🧥", hue: 160, price: 145.0, pct: 15, stock: 30 },
  { slug: "cloudstep-sneakers", name: "Cloudstep Sneakers", description: "Lightweight knit runners with a responsive foam sole for all-day comfort.", category: "Apparel", emoji: "👟", hue: 0, price: 88.0, pct: 15, stock: 45 },
  { slug: "pour-over-coffee-kit", name: "Pour-Over Coffee Kit", description: "Ceramic dripper, glass carafe and 100 filters for a better morning cup.", category: "Home", emoji: "☕", hue: 35, price: 42.0, pct: 10, stock: 70 },
  { slug: "lumen-desk-lamp", name: "Lumen Desk Lamp", description: "Dimmable LED desk lamp with adjustable colour temperature and a USB-C charging port.", category: "Home", emoji: "💡", hue: 50, price: 49.99, pct: 10, stock: 55 },
  { slug: "verde-plant-pot-set", name: "Verde Plant Pot Set", description: "Set of three matte stoneware pots with drainage holes and bamboo saucers.", category: "Home", emoji: "🪴", hue: 110, price: 36.0, pct: 10, stock: 90 },
];

const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

async function createUser(name: string, email: string, password: string) {
  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (existing) return existing.id;
  const res = await auth.api.signUpEmail({ body: { name, email, password } });
  return res.user.id;
}

async function main() {
  const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(products);
  if (n > 0) {
    console.log("Database already seeded — skipping.");
    return;
  }

  console.log("Seeding products…");
  const inserted = await db
    .insert(products)
    .values(
      PRODUCTS.map((p) => ({
        slug: p.slug,
        name: p.name,
        description: p.description,
        category: p.category,
        emoji: p.emoji,
        hue: p.hue,
        priceCents: Math.round(p.price * 100),
        commissionBps: p.pct * 100,
        stock: p.stock,
      })),
    )
    .returning();
  const bySlug = new Map(inserted.map((p) => [p.slug, p]));

  console.log("Creating demo accounts…");
  const adminId = await createUser("Store Admin", "admin@jcbstore.dev", "admin1234");
  await db.update(user).set({ role: "admin" }).where(eq(user.id, adminId));
  const affiliateUserId = await createUser("Demo Affiliate", "affiliate@jcbstore.dev", "demo1234");
  const customerId = await createUser("Demo Customer", "customer@jcbstore.dev", "demo1234");

  const [affiliate] = await db.insert(affiliates).values({ userId: affiliateUserId, code: "DEMO10" }).returning();

  console.log("Adding referral history…");
  await db.insert(referralClicks).values(
    Array.from({ length: 37 }, (_, i) => ({
      affiliateId: affiliate.id,
      landingPath: i % 3 === 0 ? "/" : "/products/aero-wireless-headphones",
      createdAt: daysAgo(i % 20),
    })),
  );

  const history: { items: [string, number][]; days: number; status: "pending" | "approved" | "paid" }[] = [
    { items: [["aero-wireless-headphones", 1]], days: 40, status: "paid" },
    { items: [["everyday-cotton-tee", 3], ["cloudstep-sneakers", 1]], days: 21, status: "approved" },
    { items: [["pour-over-coffee-kit", 1]], days: 3, status: "pending" },
  ];
  for (const h of history) {
    const lines = h.items.map(([slug, qty]) => {
      const p = bySlug.get(slug)!;
      return { productId: p.id, name: p.name, unitPriceCents: p.priceCents, qty, commissionBps: p.commissionBps };
    });
    const createdAt = daysAgo(h.days);
    const [order] = await db
      .insert(orders)
      .values({
        userId: customerId,
        affiliateId: affiliate.id,
        totalCents: lines.reduce((s, l) => s + l.unitPriceCents * l.qty, 0),
        createdAt,
      })
      .returning();
    await db.insert(orderItems).values(lines.map((l) => ({ ...l, orderId: order.id })));
    await db.insert(commissions).values({
      affiliateId: affiliate.id,
      orderId: order.id,
      amountCents: calculateCommission(lines),
      status: h.status,
      createdAt,
      updatedAt: createdAt,
    });
  }

  console.log("Done. Demo logins: admin@jcbstore.dev / admin1234, affiliate@jcbstore.dev / demo1234, customer@jcbstore.dev / demo1234");
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
