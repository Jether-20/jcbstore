-- US-42: an admin cancels a payout request that cannot be paid.
ALTER TYPE "PayoutStatus" ADD VALUE 'CANCELLED';

ALTER TABLE "payouts"
  ADD COLUMN "cancelled_at" TIMESTAMPTZ,
  ADD COLUMN "cancel_reason" TEXT,
  ADD COLUMN "cancelled_by_id" UUID;

ALTER TABLE "payouts" ADD CONSTRAINT "payouts_cancelled_by_id_fkey"
  FOREIGN KEY ("cancelled_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- A cancelled payout has its date and reason. Compared as text: a new enum value cannot be used in
-- the transaction that adds it.
ALTER TABLE "payouts" ADD CONSTRAINT "payouts_cancelled_check" CHECK (
  "status"::text <> 'CANCELLED' OR ("cancelled_at" IS NOT NULL AND "cancel_reason" IS NOT NULL)
);
