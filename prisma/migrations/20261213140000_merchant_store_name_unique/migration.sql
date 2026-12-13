-- US-06: store names are unique ignoring case ("Kape Kalye" and "KAPE KALYE" are the same store).
-- Existing duplicates (e.g. test data) keep their first row's name; later rows get the start of
-- their id added so the unique index can be created.
UPDATE "merchant_profiles" m
SET "store_name" = m."store_name" || ' (' || left(m."id"::text, 8) || ')',
    "updated_at" = now()
FROM (
    SELECT "id", row_number() OVER (PARTITION BY lower("store_name") ORDER BY "created_at", "id") AS rn
    FROM "merchant_profiles"
) d
WHERE d."id" = m."id" AND d.rn > 1;

-- CreateIndex
CREATE UNIQUE INDEX "merchant_profiles_store_name_lower_key" ON "merchant_profiles"(lower("store_name"));
