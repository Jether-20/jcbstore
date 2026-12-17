-- US-23 security review: cap recorded referral clicks per IP, whatever user agent a client sends.
-- Nullable: clicks recorded before this migration have no IP hash.
ALTER TABLE "referral_clicks" ADD COLUMN "ip_hash" TEXT;

CREATE INDEX "referral_clicks_ip_hash_created_at_idx" ON "referral_clicks"("ip_hash", "created_at");
