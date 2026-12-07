import "server-only";
import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "./password";

/**
 * JCBSTORE uses Node's built-in SQLite driver so the demo runs with zero
 * external services. The database file lives in ./data and is created and
 * seeded automatically on first access.
 */

const DB_PATH = process.env.JCB_DB_PATH ?? path.join(process.cwd(), "data", "jcbstore.db");

const SCHEMA = /* sql */ `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS products (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  slug           TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL,
  description    TEXT NOT NULL,
  category       TEXT NOT NULL,
  emoji          TEXT NOT NULL,
  hue            INTEGER NOT NULL,
  price_cents    INTEGER NOT NULL CHECK (price_cents >= 0),
  commission_bps INTEGER NOT NULL CHECK (commission_bps BETWEEN 0 AND 5000),
  stock          INTEGER NOT NULL CHECK (stock >= 0)
);

-- Single-tier affiliate program.
-- NOTE: there is intentionally no "referred_by" / "parent_id" column here.
-- Affiliates cannot recruit other affiliates and nobody earns from sign-ups.
CREATE TABLE IF NOT EXISTS affiliates (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  code       TEXT NOT NULL UNIQUE,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS referral_clicks (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id) ON DELETE CASCADE,
  landing_path TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS orders (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id),
  affiliate_id INTEGER REFERENCES affiliates(id),
  total_cents  INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'refunded')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id         INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id       INTEGER NOT NULL REFERENCES products(id),
  name             TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL,
  qty              INTEGER NOT NULL CHECK (qty > 0),
  commission_bps   INTEGER NOT NULL
);

-- One commission per referred order, computed only from product sales.
CREATE TABLE IF NOT EXISTS commissions (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  affiliate_id INTEGER NOT NULL REFERENCES affiliates(id),
  order_id     INTEGER NOT NULL UNIQUE REFERENCES orders(id),
  amount_cents INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'paid', 'void')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_clicks_affiliate ON referral_clicks(affiliate_id);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_commissions_affiliate ON commissions(affiliate_id);
`;

type SeedProduct = {
  slug: string;
  name: string;
  description: string;
  category: string;
  emoji: string;
  hue: number;
  price: number;
  commissionPct: number;
  stock: number;
};

const SEED_PRODUCTS: SeedProduct[] = [
  { slug: "aero-wireless-headphones", name: "Aero Wireless Headphones", description: "Over-ear noise-cancelling headphones with 40-hour battery life and a fold-flat travel design.", category: "Electronics", emoji: "🎧", hue: 220, price: 129.99, commissionPct: 8, stock: 40 },
  { slug: "pulse-smartwatch", name: "Pulse Smartwatch", description: "Heart-rate, sleep and workout tracking in a light aluminium case with a 7-day battery.", category: "Electronics", emoji: "⌚", hue: 200, price: 189.0, commissionPct: 8, stock: 25 },
  { slug: "nova-mechanical-keyboard", name: "Nova Mechanical Keyboard", description: "Hot-swappable 75% keyboard with gasket mount, PBT keycaps and a quiet tactile feel.", category: "Electronics", emoji: "⌨️", hue: 260, price: 99.5, commissionPct: 8, stock: 60 },
  { slug: "drift-portable-speaker", name: "Drift Portable Speaker", description: "Waterproof Bluetooth speaker with deep bass and a strap for the trail or the beach.", category: "Electronics", emoji: "🔊", hue: 180, price: 59.99, commissionPct: 8, stock: 80 },
  { slug: "trailblazer-backpack", name: "Trailblazer Backpack", description: "28L weatherproof daypack with a padded laptop sleeve and hidden passport pocket.", category: "Bags", emoji: "🎒", hue: 30, price: 74.0, commissionPct: 12, stock: 50 },
  { slug: "weekender-duffel", name: "Weekender Duffel", description: "Waxed canvas duffel with leather handles, sized for two nights away.", category: "Bags", emoji: "👜", hue: 20, price: 110.0, commissionPct: 12, stock: 20 },
  { slug: "everyday-cotton-tee", name: "Everyday Cotton Tee", description: "Heavyweight organic cotton tee with a relaxed fit that holds its shape wash after wash.", category: "Apparel", emoji: "👕", hue: 140, price: 24.0, commissionPct: 15, stock: 200 },
  { slug: "summit-rain-jacket", name: "Summit Rain Jacket", description: "Packable 2.5-layer shell with taped seams, pit zips and an adjustable hood.", category: "Apparel", emoji: "🧥", hue: 160, price: 145.0, commissionPct: 15, stock: 30 },
  { slug: "cloudstep-sneakers", name: "Cloudstep Sneakers", description: "Lightweight knit runners with a responsive foam sole for all-day comfort.", category: "Apparel", emoji: "👟", hue: 0, price: 88.0, commissionPct: 15, stock: 45 },
  { slug: "pour-over-coffee-kit", name: "Pour-Over Coffee Kit", description: "Ceramic dripper, glass carafe and 100 filters for a better morning cup.", category: "Home", emoji: "☕", hue: 35, price: 42.0, commissionPct: 10, stock: 70 },
  { slug: "lumen-desk-lamp", name: "Lumen Desk Lamp", description: "Dimmable LED desk lamp with adjustable colour temperature and a USB-C charging port.", category: "Home", emoji: "💡", hue: 50, price: 49.99, commissionPct: 10, stock: 55 },
  { slug: "verde-plant-pot-set", name: "Verde Plant Pot Set", description: "Set of three matte stoneware pots with drainage holes and bamboo saucers.", category: "Home", emoji: "🪴", hue: 110, price: 36.0, commissionPct: 10, stock: 90 },
];

function seed(db: DatabaseSync) {
  const hasProducts = db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number };
  if (hasProducts.n > 0) return;

  db.exec("BEGIN");
  try {
    const insertProduct = db.prepare(
      `INSERT INTO products (slug, name, description, category, emoji, hue, price_cents, commission_bps, stock)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of SEED_PRODUCTS) {
      insertProduct.run(p.slug, p.name, p.description, p.category, p.emoji, p.hue, Math.round(p.price * 100), p.commissionPct * 100, p.stock);
    }

    const insertUser = db.prepare(
      "INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, ?)",
    );
    insertUser.run("admin@jcbstore.dev", "Store Admin", hashPassword("admin1234"), "admin");
    const affiliateUser = insertUser.run("affiliate@jcbstore.dev", "Demo Affiliate", hashPassword("demo1234"), "customer");
    const customer = insertUser.run("customer@jcbstore.dev", "Demo Customer", hashPassword("demo1234"), "customer");

    const affiliate = db
      .prepare("INSERT INTO affiliates (user_id, code) VALUES (?, ?)")
      .run(affiliateUser.lastInsertRowid, "DEMO10");
    const affiliateId = Number(affiliate.lastInsertRowid);

    // Some historical clicks and referred orders so the dashboards aren't empty.
    const insertClick = db.prepare(
      "INSERT INTO referral_clicks (affiliate_id, landing_path, created_at) VALUES (?, ?, datetime('now', ?))",
    );
    for (let i = 0; i < 37; i++) {
      insertClick.run(affiliateId, i % 3 === 0 ? "/" : "/products/aero-wireless-headphones", `-${i % 20} days`);
    }

    const history: { items: [string, number][]; daysAgo: number; status: "pending" | "approved" | "paid" }[] = [
      { items: [["aero-wireless-headphones", 1]], daysAgo: 40, status: "paid" },
      { items: [["everyday-cotton-tee", 3], ["cloudstep-sneakers", 1]], daysAgo: 21, status: "approved" },
      { items: [["pour-over-coffee-kit", 1]], daysAgo: 3, status: "pending" },
    ];
    for (const h of history) {
      createOrder(db, Number(customer.lastInsertRowid), affiliateId, h.items, `-${h.daysAgo} days`, h.status);
    }

    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Seed helper only: writes an order with its commission, without touching stock. */
function createOrder(
  db: DatabaseSync,
  userId: number,
  affiliateId: number,
  items: [string, number][],
  offset: string,
  commissionStatus: "pending" | "approved" | "paid",
) {
  const products = items.map(([slug, qty]) => {
    const p = db.prepare("SELECT id, name, price_cents, commission_bps FROM products WHERE slug = ?").get(slug) as {
      id: number;
      name: string;
      price_cents: number;
      commission_bps: number;
    };
    return { ...p, qty };
  });
  const total = products.reduce((s, p) => s + p.price_cents * p.qty, 0);
  const commission = products.reduce((s, p) => s + Math.floor((p.price_cents * p.qty * p.commission_bps) / 10_000), 0);

  const order = db
    .prepare("INSERT INTO orders (user_id, affiliate_id, total_cents, created_at) VALUES (?, ?, ?, datetime('now', ?))")
    .run(userId, affiliateId, total, offset);
  const orderId = order.lastInsertRowid;
  for (const p of products) {
    db.prepare(
      "INSERT INTO order_items (order_id, product_id, name, unit_price_cents, qty, commission_bps) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(orderId, p.id, p.name, p.price_cents, p.qty, p.commission_bps);
  }
  db.prepare(
    "INSERT INTO commissions (affiliate_id, order_id, amount_cents, status, created_at, updated_at) VALUES (?, ?, ?, ?, datetime('now', ?), datetime('now', ?))",
  ).run(affiliateId, orderId, commission, commissionStatus, offset, offset);
}

function open(): DatabaseSync {
  mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec(SCHEMA);
  seed(db);
  return db;
}

// Reuse one connection across hot reloads in development.
const globalForDb = globalThis as unknown as { __jcbDb?: DatabaseSync };

export function getDb(): DatabaseSync {
  if (!globalForDb.__jcbDb) globalForDb.__jcbDb = open();
  return globalForDb.__jcbDb;
}

/** Run `fn` inside a transaction; rolls back if it throws. */
export function transaction<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
