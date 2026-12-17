-- TS-15: replace the legacy affiliate tables with the docs/04 3.3 design.
-- The legacy tables only ever held demo data, so they are dropped or emptied, not migrated.

-- 1. Referral clicks: the old rows point to the legacy affiliates table and have no visitor hash.
DELETE FROM "referral_clicks";
ALTER TABLE "referral_clicks" DROP CONSTRAINT "referral_clicks_affiliate_id_fkey";
DROP INDEX "referral_clicks_affiliate_id_idx";
ALTER TABLE "referral_clicks" ADD COLUMN "visitor_hash" TEXT NOT NULL;

CREATE INDEX "referral_clicks_affiliate_id_created_at_idx" ON "referral_clicks"("affiliate_id", "created_at");
CREATE INDEX "referral_clicks_visitor_hash_affiliate_id_created_at_idx" ON "referral_clicks"("visitor_hash", "affiliate_id", "created_at");

ALTER TABLE "referral_clicks" ADD CONSTRAINT "referral_clicks_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 2. Drop the legacy affiliates table and its enum.
ALTER TABLE "affiliates" DROP CONSTRAINT "affiliates_user_id_fkey";
DROP TABLE "affiliates";
DROP TYPE "AffiliateStatus";

-- 3. Earnings and commissions (created at payment by US-24).
CREATE TYPE "EarningStatus" AS ENUM ('PENDING', 'APPROVED', 'REVERSED', 'PAID');

CREATE TABLE "merchant_earnings" (
    "id" UUID NOT NULL,
    "merchant_id" UUID NOT NULL,
    "merchant_order_id" UUID NOT NULL,
    "amount_centavos" INTEGER NOT NULL,
    "status" "EarningStatus" NOT NULL DEFAULT 'PENDING',
    "approved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "merchant_earnings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "merchant_earnings_amount_check" CHECK ("amount_centavos" >= 0)
);

CREATE UNIQUE INDEX "merchant_earnings_merchant_order_id_key" ON "merchant_earnings"("merchant_order_id");
CREATE INDEX "merchant_earnings_merchant_id_status_idx" ON "merchant_earnings"("merchant_id", "status");

ALTER TABLE "merchant_earnings" ADD CONSTRAINT "merchant_earnings_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "merchant_earnings" ADD CONSTRAINT "merchant_earnings_merchant_order_id_fkey" FOREIGN KEY ("merchant_order_id") REFERENCES "merchant_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "commissions" (
    "id" UUID NOT NULL,
    "affiliate_id" UUID NOT NULL,
    "merchant_order_id" UUID NOT NULL,
    "amount_centavos" INTEGER NOT NULL,
    "status" "EarningStatus" NOT NULL DEFAULT 'PENDING',
    "approved_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "commissions_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "commissions_amount_check" CHECK ("amount_centavos" >= 0)
);

CREATE UNIQUE INDEX "commissions_merchant_order_id_key" ON "commissions"("merchant_order_id");
CREATE INDEX "commissions_affiliate_id_status_idx" ON "commissions"("affiliate_id", "status");

ALTER TABLE "commissions" ADD CONSTRAINT "commissions_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliate_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_merchant_order_id_fkey" FOREIGN KEY ("merchant_order_id") REFERENCES "merchant_orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
