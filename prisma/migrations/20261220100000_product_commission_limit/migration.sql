-- US-33 security review: a product's commission can never be above the 50% settings cap, so
-- platform fee (at most 50%) + product commission can never pass 100% and make a merchant
-- earning negative at payment, even if a row is written outside the app.
ALTER TABLE "products" DROP CONSTRAINT "products_commission_check";
ALTER TABLE "products" ADD CONSTRAINT "products_commission_check" CHECK ("commission_rate_bps" BETWEEN 0 AND 5000);
