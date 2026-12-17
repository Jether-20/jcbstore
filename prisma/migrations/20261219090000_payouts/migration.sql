-- TS-16: payouts (docs/04 3.3). Merchants and affiliates request them (US-30); admins mark them paid (US-31).

-- CreateEnum
CREATE TYPE "PayeeType" AS ENUM ('MERCHANT', 'AFFILIATE');

-- CreateEnum
CREATE TYPE "PayoutStatus" AS ENUM ('REQUESTED', 'PAID');

-- AlterTable
ALTER TABLE "commissions" ADD COLUMN     "payout_id" UUID;

-- AlterTable
ALTER TABLE "merchant_earnings" ADD COLUMN     "payout_id" UUID;

-- CreateTable
CREATE TABLE "payouts" (
    "id" UUID NOT NULL,
    "payee_type" "PayeeType" NOT NULL,
    "merchant_id" UUID,
    "affiliate_id" UUID,
    "amount_centavos" INTEGER NOT NULL,
    "gcash_number" TEXT NOT NULL,
    "status" "PayoutStatus" NOT NULL DEFAULT 'REQUESTED',
    "reference" TEXT,
    "requested_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "paid_at" TIMESTAMPTZ,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payouts_status_requested_at_idx" ON "payouts"("status", "requested_at");

-- CreateIndex
CREATE INDEX "payouts_merchant_id_requested_at_idx" ON "payouts"("merchant_id", "requested_at");

-- CreateIndex
CREATE INDEX "payouts_affiliate_id_requested_at_idx" ON "payouts"("affiliate_id", "requested_at");

-- CreateIndex
CREATE INDEX "commissions_payout_id_idx" ON "commissions"("payout_id");

-- CreateIndex
CREATE INDEX "merchant_earnings_payout_id_idx" ON "merchant_earnings"("payout_id");

-- AddForeignKey
ALTER TABLE "merchant_earnings" ADD CONSTRAINT "merchant_earnings_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commissions" ADD CONSTRAINT "commissions_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "payouts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_merchant_id_fkey" FOREIGN KEY ("merchant_id") REFERENCES "merchant_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_affiliate_id_fkey" FOREIGN KEY ("affiliate_id") REFERENCES "affiliate_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Exactly one payee, matching payee_type.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_payee_check" CHECK (
  ("payee_type" = 'MERCHANT' AND "merchant_id" IS NOT NULL AND "affiliate_id" IS NULL)
  OR ("payee_type" = 'AFFILIATE' AND "affiliate_id" IS NOT NULL AND "merchant_id" IS NULL)
);
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_amount_check" CHECK ("amount_centavos" >= 0);
-- A paid payout has its date and the admin's reference.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_paid_check" CHECK (
  "status" <> 'PAID' OR ("paid_at" IS NOT NULL AND "reference" IS NOT NULL)
);

-- At most one open (REQUESTED) payout per merchant and per affiliate.
CREATE UNIQUE INDEX "payouts_one_open_per_merchant" ON "payouts"("merchant_id") WHERE "status" = 'REQUESTED';
CREATE UNIQUE INDEX "payouts_one_open_per_affiliate" ON "payouts"("affiliate_id") WHERE "status" = 'REQUESTED';
