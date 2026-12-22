-- AlterTable
ALTER TABLE "drafts" ADD COLUMN     "warnings" TEXT[] DEFAULT ARRAY[]::TEXT[];
