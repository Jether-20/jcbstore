-- US-41 (FR-ORD-11, security review H1): one row per payment received that could not be applied.
-- CreateEnum
CREATE TYPE "UnappliedPaymentReason" AS ENUM ('STOCK_OUT', 'NOT_ON_SALE', 'WRONG_AMOUNT', 'ORDER_CLOSED');

-- CreateTable
CREATE TABLE "unapplied_payments" (
    "id" UUID NOT NULL,
    "event_id" TEXT NOT NULL,
    "order_id" UUID NOT NULL,
    "amount_centavos" INTEGER NOT NULL,
    "reason" "UnappliedPaymentReason" NOT NULL,
    "detail" TEXT NOT NULL,
    "received_at" TIMESTAMPTZ NOT NULL,
    "refunded_at" TIMESTAMPTZ,
    "refunded_by_id" UUID,
    "refund_reference" TEXT,

    CONSTRAINT "unapplied_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "unapplied_payments_event_id_key" ON "unapplied_payments"("event_id");

-- CreateIndex
CREATE UNIQUE INDEX "unapplied_payments_refund_reference_key" ON "unapplied_payments"("refund_reference");

-- CreateIndex
CREATE INDEX "unapplied_payments_order_id_idx" ON "unapplied_payments"("order_id");

-- AddForeignKey
ALTER TABLE "unapplied_payments" ADD CONSTRAINT "unapplied_payments_order_id_fkey" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unapplied_payments" ADD CONSTRAINT "unapplied_payments_refunded_by_id_fkey" FOREIGN KEY ("refunded_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Never a negative amount; a refund always has its date and reference together.
ALTER TABLE "unapplied_payments" ADD CONSTRAINT "unapplied_payments_check" CHECK (
  "amount_centavos" >= 0
  AND (("refunded_at" IS NULL) = ("refund_reference" IS NULL))
);

-- The admin lists the payments still to return.
CREATE INDEX "unapplied_payments_open_idx" ON "unapplied_payments"("received_at") WHERE "refunded_at" IS NULL;
