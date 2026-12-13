-- AlterTable
ALTER TABLE "merchant_profiles" ADD COLUMN     "reviewed_at" TIMESTAMPTZ,
ADD COLUMN     "reviewed_by_id" UUID;

-- CreateIndex
CREATE INDEX "merchant_profiles_status_created_at_idx" ON "merchant_profiles"("status", "created_at");

-- AddForeignKey
ALTER TABLE "merchant_profiles" ADD CONSTRAINT "merchant_profiles_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
