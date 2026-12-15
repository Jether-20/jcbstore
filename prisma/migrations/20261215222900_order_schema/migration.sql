-- TS-14: replace the legacy order tables with the docs/04 3.3 design.
-- The legacy tables only ever held demo checkouts (no real payment), so they are dropped, not migrated.
-- MerchantEarning and the new Commission table come with US-24 (Sprint 3).

-- 1. Drop the legacy order tables and their enums.
DROP TABLE "commissions";
DROP TABLE "order_items";
DROP TABLE "orders";
DROP TYPE "CommissionStatus";
DROP TYPE "OrderStatus";

-- 2. Enums.
CREATE TYPE "OrderStatus" AS ENUM ('PENDING', 'PAID', 'CANCELLED', 'REFUNDED');
CREATE TYPE "MerchantOrderStatus" AS ENUM ('AWAITING_PAYMENT', 'TO_SHIP', 'SHIPPED', 'DELIVERED', 'REFUNDED', 'CANCELLED');
CREATE TYPE "WebhookEventStatus" AS ENUM ('PROCESSED', 'IGNORED', 'FAILED');

-- 3. Cart.
CREATE TABLE "cart_items" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cart_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "cart_items_quantity_check" CHECK ("quantity" > 0)
);

CREATE UNIQUE INDEX "cart_items_user_id_product_id_key" ON "cart_items"("user_id", "product_id");

ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "cart_items" ADD CONSTRAINT "cart_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 4. Orders.
CREATE TABLE "orders" (
    "id" UUID NOT NULL,
    "order_number" TEXT NOT NULL,
    "customer_id" UUID NOT NULL,
    "status" "OrderStatus" NOT NULL DEFAULT 'PENDING',
    "total_centavos" INTEGER NOT NULL,
    "affiliate_id" UUID,
    "shipping_name" TEXT NOT NULL,
    "shipping_address" TEXT NOT NULL,
    "shipping_phone" TEXT NOT NULL,
    "paymongo_checkout_id" TEXT,
    "paid_at" TIMESTAMPTZ,
    "cancelled_at" TIMESTAMPTZ,
    "refunded_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "orders_total_check" CHECK ("total_centavos" >= 0)
);

CREATE UNIQUE INDEX "orders_order_number_key" ON "orders"("order_number");
CREATE UNIQUE INDEX "orders_paymongo_checkout_id_key" ON "orders"("paymongo_checkout_id");
CREATE INDEX "orders_customer_id_created_at_idx" ON "orders"("customer_id", "created_at");
CREATE INDEX "orders_affiliate_id_idx" ON "orders"("affiliate_id");

ALTER TABLE "orders" ADD CONSTRAINT "orders_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "orders" ADD CONSTRAINT "orders_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliate_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 5. Merchant orders: one per merchant in an order.
CREATE TABLE "merchant_orders" (
    "id" UUID NOT NULL,
    "order_id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "status" "MerchantOrderStatus" NOT NULL DEFAULT 'AWAITING_PAYMENT',
    "subtotal_centavos" INTEGER NOT NULL,
    "shipped_at" TIMESTAMPTZ,
    "delivered_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_orders_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "merchant_orders_subtotal_check" CHECK ("subtotal_centavos" >= 0)
);

CREATE UNIQUE INDEX "merchant_orders_order_id_merchant_id_key" ON "merchant_orders"("order_id", "merchant_id");
CREATE INDEX "merchant_orders_merchant_id_status_idx" ON "merchant_orders"("merchant_id", "status");

ALTER TABLE "merchant_orders" ADD CONSTRAINT "merchant_orders_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "merchant_orders" ADD CONSTRAINT "merchant_orders_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Order items. Rates and split amounts stay null until payment locks them (BR-09).
CREATE TABLE "order_items" (
    "id" UUID NOT NULL,
    "merchant_order_id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "product_name" TEXT NOT NULL,
    "unit_price_centavos" INTEGER NOT NULL,
    "quantity" INTEGER NOT NULL,
    "line_total_centavos" INTEGER NOT NULL,
    "platform_fee_bps" INTEGER,
    "commission_rate_bps" INTEGER,
    "platform_fee_centavos" INTEGER,
    "commission_centavos" INTEGER,
    "merchant_earning_centavos" INTEGER,

    CONSTRAINT "order_items_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "order_items_quantity_check" CHECK ("quantity" > 0),
    CONSTRAINT "order_items_amounts_check" CHECK (
        "unit_price_centavos" >= 0 AND "line_total_centavos" >= 0
        AND ("platform_fee_centavos" IS NULL OR "platform_fee_centavos" >= 0)
        AND ("commission_centavos" IS NULL OR "commission_centavos" >= 0)
        AND ("merchant_earning_centavos" IS NULL OR "merchant_earning_centavos" >= 0)
    ),
    CONSTRAINT "order_items_rates_check" CHECK (
        ("platform_fee_bps" IS NULL OR "platform_fee_bps" BETWEEN 0 AND 10000)
        AND ("commission_rate_bps" IS NULL OR "commission_rate_bps" BETWEEN 0 AND 10000)
    )
);

CREATE INDEX "order_items_merchant_order_id_idx" ON "order_items"("merchant_order_id");
CREATE INDEX "order_items_product_id_idx" ON "order_items"("product_id");

ALTER TABLE "order_items" ADD CONSTRAINT "order_items_merchant_order_id_fkey" FOREIGN KEY ("merchant_order_id") REFERENCES "merchant_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "order_items" ADD CONSTRAINT "order_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. PayMongo webhook events: the id is PayMongo's event id (idempotency).
CREATE TABLE "webhook_events" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "WebhookEventStatus" NOT NULL,
    "error" TEXT,
    "received_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "webhook_events_pkey" PRIMARY KEY ("id")
);
