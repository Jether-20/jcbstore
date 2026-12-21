-- US-34 security review: remember the merchant's own is_active when an admin deactivates a product,
-- so activating it again restores that instead of putting a product the merchant hid back on sale.
ALTER TABLE "products" ADD COLUMN "active_before_admin" BOOLEAN;
