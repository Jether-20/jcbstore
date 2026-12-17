-- US-21: who made the last decision on an affiliate application, and when (same as merchants, US-07).
ALTER TABLE "affiliate_profiles" ADD COLUMN "reviewed_at" TIMESTAMPTZ,
ADD COLUMN "reviewed_by_id" UUID;

CREATE INDEX "affiliate_profiles_status_created_at_idx" ON "affiliate_profiles"("status", "created_at");

ALTER TABLE "affiliate_profiles" ADD CONSTRAINT "affiliate_profiles_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
