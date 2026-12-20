-- US-31 security review: one GCash transfer cannot settle two payouts. NULLs (unpaid payouts) do not
-- conflict. No payout has a reference before US-31, so this cannot fail on existing rows.
CREATE UNIQUE INDEX "payouts_reference_key" ON "payouts"("reference");
