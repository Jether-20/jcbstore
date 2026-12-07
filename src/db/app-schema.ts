import { relations, sql } from "drizzle-orm";
import { check, index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { user } from "./auth-schema";

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

export const products = pgTable(
  "products",
  {
    id: serial("id").primaryKey(),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    description: text("description").notNull(),
    category: text("category").notNull(),
    emoji: text("emoji").notNull(),
    hue: integer("hue").notNull(),
    priceCents: integer("price_cents").notNull(),
    /** Commission rate in basis points: 1000 = 10%. */
    commissionBps: integer("commission_bps").notNull(),
    stock: integer("stock").notNull(),
  },
  (t) => [
    check("products_price_check", sql`${t.priceCents} >= 0`),
    check("products_commission_check", sql`${t.commissionBps} between 0 and 5000`),
    check("products_stock_check", sql`${t.stock} >= 0`),
  ],
);

/**
 * Single-tier affiliate program.
 * NOTE: there is intentionally no "referred_by" / "parent_id" column.
 * Affiliates cannot recruit other affiliates and nobody earns from sign-ups.
 */
export const affiliates = pgTable("affiliates", {
  id: serial("id").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => user.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  status: text("status", { enum: ["active", "suspended"] }).notNull().default("active"),
  createdAt: createdAt(),
});

export const referralClicks = pgTable(
  "referral_clicks",
  {
    id: serial("id").primaryKey(),
    affiliateId: integer("affiliate_id")
      .notNull()
      .references(() => affiliates.id, { onDelete: "cascade" }),
    landingPath: text("landing_path").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("referral_clicks_affiliate_idx").on(t.affiliateId)],
);

export const orders = pgTable(
  "orders",
  {
    id: serial("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    affiliateId: integer("affiliate_id").references(() => affiliates.id),
    totalCents: integer("total_cents").notNull(),
    status: text("status", { enum: ["paid", "refunded"] }).notNull().default("paid"),
    createdAt: createdAt(),
  },
  (t) => [index("orders_user_idx").on(t.userId), index("orders_affiliate_idx").on(t.affiliateId)],
);

export const orderItems = pgTable(
  "order_items",
  {
    id: serial("id").primaryKey(),
    orderId: integer("order_id")
      .notNull()
      .references(() => orders.id, { onDelete: "cascade" }),
    productId: integer("product_id")
      .notNull()
      .references(() => products.id),
    name: text("name").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
    qty: integer("qty").notNull(),
    /** Rate locked in at the time of sale. */
    commissionBps: integer("commission_bps").notNull(),
  },
  (t) => [index("order_items_order_idx").on(t.orderId), check("order_items_qty_check", sql`${t.qty} > 0`)],
);

/** One commission per referred order, computed only from product sales. */
export const commissions = pgTable(
  "commissions",
  {
    id: serial("id").primaryKey(),
    affiliateId: integer("affiliate_id")
      .notNull()
      .references(() => affiliates.id),
    orderId: integer("order_id")
      .notNull()
      .unique()
      .references(() => orders.id),
    amountCents: integer("amount_cents").notNull(),
    status: text("status", { enum: ["pending", "approved", "paid", "void"] }).notNull().default("pending"),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("commissions_affiliate_idx").on(t.affiliateId)],
);

export const ordersRelations = relations(orders, ({ many, one }) => ({
  items: many(orderItems),
  commission: one(commissions, { fields: [orders.id], references: [commissions.orderId] }),
}));

export const orderItemsRelations = relations(orderItems, ({ one }) => ({
  order: one(orders, { fields: [orderItems.orderId], references: [orders.id] }),
}));

export type Product = typeof products.$inferSelect;
export type Affiliate = typeof affiliates.$inferSelect;
export type CommissionStatus = (typeof commissions.status.enumValues)[number];
