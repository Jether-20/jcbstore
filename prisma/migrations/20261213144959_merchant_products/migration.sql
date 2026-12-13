-- US-08: products belong to a merchant (docs/04 3.3), with images, an active flag and
-- docs/04 field names. Adds the one-row settings table with the docs defaults.

-- 1. Remove the old demo store data. Old demo products have no merchant, so they cannot be kept
--    once merchant_id is required. This is sample data (docs/02 1.4); US-09 seeds the store again.
--    Order items cascade with their orders; commissions point at orders, so they go first.
DELETE FROM "commissions" WHERE "order_id" IN (
    SELECT DISTINCT oi."order_id" FROM "order_items" oi
);
DELETE FROM "orders" WHERE "id" IN (SELECT DISTINCT "order_id" FROM "order_items");
DELETE FROM "products";

-- 2. Reshape products. Dropping the old columns also drops their old check constraints.
DROP INDEX "products_category_id_idx";

ALTER TABLE "products" DROP COLUMN "commission_bps",
DROP COLUMN "emoji",
DROP COLUMN "hue",
DROP COLUMN "price_cents",
ADD COLUMN     "merchant_id" UUID NOT NULL,
ADD COLUMN     "price_centavos" INTEGER NOT NULL,
ADD COLUMN     "commission_rate_bps" INTEGER NOT NULL,
ADD COLUMN     "image_urls" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "is_active" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN     "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- The stock column stays, so its old check is replaced by name.
ALTER TABLE "products" DROP CONSTRAINT IF EXISTS "products_stock_check";
ALTER TABLE "products" ADD CONSTRAINT "products_price_check" CHECK ("price_centavos" > 0);
ALTER TABLE "products" ADD CONSTRAINT "products_stock_check" CHECK ("stock" >= 0);
ALTER TABLE "products" ADD CONSTRAINT "products_commission_check" CHECK ("commission_rate_bps" BETWEEN 0 AND 10000);
ALTER TABLE "products" ADD CONSTRAINT "products_images_check" CHECK (cardinality("image_urls") BETWEEN 1 AND 5);

CREATE INDEX "products_is_active_category_id_idx" ON "products"("is_active", "category_id");
CREATE INDEX "products_merchant_id_idx" ON "products"("merchant_id");
CREATE INDEX "products_name_idx" ON "products"("name");

ALTER TABLE "products" ADD CONSTRAINT "products_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 3. Settings: exactly one row (id 1) with the defaults from docs/seed-data.md section 2.
CREATE TABLE "settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "platform_fee_bps" INTEGER NOT NULL DEFAULT 500,
    "default_commission_bps" INTEGER NOT NULL DEFAULT 1000,
    "min_commission_bps" INTEGER NOT NULL DEFAULT 500,
    "max_commission_bps" INTEGER NOT NULL DEFAULT 3000,
    "attribution_days" INTEGER NOT NULL DEFAULT 30,
    "return_window_days" INTEGER NOT NULL DEFAULT 7,
    "min_payout_centavos" INTEGER NOT NULL DEFAULT 50000,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "settings_single_row" CHECK ("id" = 1),
    CONSTRAINT "settings_commission_range" CHECK (
        0 <= "min_commission_bps" AND "min_commission_bps" <= "default_commission_bps"
        AND "default_commission_bps" <= "max_commission_bps" AND "max_commission_bps" <= 10000
    )
);

INSERT INTO "settings" ("id") VALUES (1);
