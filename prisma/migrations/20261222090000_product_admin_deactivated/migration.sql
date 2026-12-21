-- US-34: an admin can deactivate any product; only an admin can activate it again.
ALTER TABLE "products" ADD COLUMN "admin_deactivated_at" TIMESTAMPTZ;

-- A product an admin deactivated is never active: no merchant update can show it again.
ALTER TABLE "products" ADD CONSTRAINT "products_admin_deactivated_check"
  CHECK ("admin_deactivated_at" IS NULL OR "is_active" = false);
