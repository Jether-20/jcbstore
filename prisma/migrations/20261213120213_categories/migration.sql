-- US-05: categories managed by admins. Product.category (free text) becomes Product.category_id.
-- Existing products keep their category: every distinct text value becomes a category row first.

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_slug_key" ON "categories"("slug");

-- Names are unique ignoring case ("Coffee" and "COFFEE" are the same category).
CREATE UNIQUE INDEX "categories_name_lower_key" ON "categories"(lower("name"));

-- Backfill: one category per distinct product category. The slug follows src/server/domain/slug.ts
-- for plain ASCII names ("&" -> "and", anything else -> "-"). Names that give the same slug
-- (e.g. "Home" and "home") are merged into the first one.
CREATE TEMP TABLE "_product_category" AS
SELECT DISTINCT
    "category" AS "old_name",
    trim(both '-' from regexp_replace(lower(replace(trim("category"), '&', ' and ')), '[^a-z0-9]+', '-', 'g')) AS "slug"
FROM "products";

INSERT INTO "categories" ("id", "name", "slug")
SELECT DISTINCT ON ("slug") gen_random_uuid(), regexp_replace(trim("old_name"), '\s+', ' ', 'g'), "slug"
FROM "_product_category"
WHERE "slug" <> ''
ORDER BY "slug", "old_name";

-- A category text that has no letters or digits at all goes to "Uncategorized".
INSERT INTO "categories" ("id", "name", "slug")
SELECT gen_random_uuid(), 'Uncategorized', 'uncategorized'
WHERE EXISTS (SELECT 1 FROM "_product_category" WHERE "slug" = '')
ON CONFLICT DO NOTHING;

-- AlterTable: add the link, fill it, then make it required.
ALTER TABLE "products" ADD COLUMN "category_id" UUID;

UPDATE "products" p
SET "category_id" = c."id"
FROM "_product_category" pc
JOIN "categories" c ON c."slug" = CASE WHEN pc."slug" = '' THEN 'uncategorized' ELSE pc."slug" END
WHERE pc."old_name" = p."category";

ALTER TABLE "products" ALTER COLUMN "category_id" SET NOT NULL;
ALTER TABLE "products" DROP COLUMN "category";

DROP TABLE "_product_category";

-- CreateIndex
CREATE INDEX "products_category_id_idx" ON "products"("category_id");

-- AddForeignKey: a category that still has products cannot be deleted.
ALTER TABLE "products" ADD CONSTRAINT "products_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
