-- US-01: first/last name on the user, and role as an enum (docs/04-system-design.md 3.3).
-- Written to be safe on a table that already has rows: names are backfilled from "name",
-- and existing "customer"/"admin" role strings are converted instead of dropped.

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('CUSTOMER', 'ADMIN');

-- Names
ALTER TABLE "user" ADD COLUMN "first_name" TEXT, ADD COLUMN "last_name" TEXT;
UPDATE "user" SET
  "first_name" = split_part("name", ' ', 1),
  "last_name"  = NULLIF(btrim(substr("name", length(split_part("name", ' ', 1)) + 1)), '');
ALTER TABLE "user" ALTER COLUMN "first_name" SET NOT NULL;

-- Role: text "customer" | "admin" -> enum
ALTER TABLE "user" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "user" ALTER COLUMN "role" TYPE "Role"
  USING (CASE WHEN "role" = 'admin' THEN 'ADMIN' ELSE 'CUSTOMER' END)::"Role";
ALTER TABLE "user" ALTER COLUMN "role" SET DEFAULT 'CUSTOMER';
ALTER TABLE "user" ALTER COLUMN "role" SET NOT NULL;
