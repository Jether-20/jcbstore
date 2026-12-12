-- CreateEnum
CREATE TYPE "MaritalStatus" AS ENUM ('SINGLE', 'MARRIED', 'WIDOWED', 'LEGALLY_SEPARATED', 'ANNULLED', 'PREFER_NOT_TO_SAY');

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "birth_date" DATE,
ADD COLUMN     "marital_status" "MaritalStatus",
ADD COLUMN     "middle_name" TEXT;
