-- US-43: a refund saves the admin and the GCash refund reference.
ALTER TABLE "orders"
  ADD COLUMN "refunded_by_id" UUID,
  ADD COLUMN "refund_reference" TEXT;

ALTER TABLE "orders" ADD CONSTRAINT "orders_refunded_by_id_fkey"
  FOREIGN KEY ("refunded_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- One GCash transfer settles one refund.
CREATE UNIQUE INDEX "orders_refund_reference_key" ON "orders"("refund_reference");
