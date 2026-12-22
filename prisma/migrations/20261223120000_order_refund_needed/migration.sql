-- US-41 (FR-ORD-11): flag a PENDING order whose payment could not be applied, for an admin refund.
ALTER TABLE "orders"
  ADD COLUMN "refund_needed_at" TIMESTAMPTZ,
  ADD COLUMN "refund_needed_reason" TEXT,
  ADD COLUMN "refund_due_centavos" INTEGER;

-- A flag always says why and how much (never a negative amount).
ALTER TABLE "orders" ADD CONSTRAINT "orders_refund_needed_check" CHECK (
  "refund_needed_at" IS NULL
  OR ("refund_needed_reason" IS NOT NULL AND "refund_due_centavos" IS NOT NULL AND "refund_due_centavos" >= 0)
);

-- The admin lists flagged orders.
CREATE INDEX "orders_refund_needed_at_idx" ON "orders"("refund_needed_at") WHERE "refund_needed_at" IS NOT NULL;
